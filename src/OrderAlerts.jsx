import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { Dialog } from './buyer-components.jsx'
import { request } from './seller-api.js'

function applicationKey(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}

export default function OrderAlerts() {
  const [open, setOpen] = useState(false)
  return <>
    <button className="seller-button" type="button" onClick={() => setOpen(true)}><Bell size={17} /> Order alerts</button>
    {open && <AlertSettings close={() => setOpen(false)} />}
  </>
}

function AlertSettings({ close }) {
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  const [setup, setSetup] = useState(null)
  const [subscription, setSubscription] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!supported) return
    const controller = new AbortController()
    Promise.all([
      navigator.serviceWorker.register('/order-alert-worker.js').then(() => navigator.serviceWorker.ready),
      request('/order-alerts', { signal: controller.signal })
    ]).then(async ([worker, { publicKey, emailBackup }]) => {
      const key = applicationKey(publicKey)
      let saved = await worker.pushManager.getSubscription()
      if (saved) {
        const currentKey = new Uint8Array(saved.options.applicationServerKey)
        if (currentKey.length !== key.length || currentKey.some((byte, index) => byte !== key[index])) {
          await saved.unsubscribe()
          saved = null
        }
      }
      const enabled = saved && (await request('/order-alerts/status', {
        method: 'POST', data: { endpoint: saved.endpoint }, signal: controller.signal
      })).enabled
      if (controller.signal.aborted) return
      setSubscription(enabled ? saved : null)
      setSetup({ worker, key, emailBackup })
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [supported])

  async function change(action) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      if (action === 'enable') {
        const device = await setup.worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: setup.key })
        try {
          await request('/order-alerts', { method: 'PUT', data: device.toJSON() })
        } catch (err) {
          await device.unsubscribe().catch(() => {})
          throw err
        }
        setSubscription(device)
        setStatus('This device is subscribed to new pickup orders.')
      } else if (action === 'disable') {
        await request('/order-alerts', { method: 'DELETE', data: { endpoint: subscription.endpoint } })
        await subscription.unsubscribe().catch(() => {})
        setSubscription(null)
        setStatus('Order alerts are off on this device.')
      } else {
        await request('/order-alerts/test', { method: 'POST', data: { endpoint: subscription.endpoint } })
        setStatus('Test sent to your browser’s push service. Check your notifications.')
      }
    } catch (err) {
      if (err.status === 410 && subscription) {
        await subscription.unsubscribe().catch(() => {})
        setSubscription(null)
      }
      setError(Notification.permission === 'denied' ? 'Allow notifications in your browser or device settings, then try again.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return <Dialog heading="Order alerts" onClose={close} busy={busy} className="seller-action-modal">
    <p className="modal-copy">Get an alert for new pickup orders, even when the dashboard is closed. Tap the alert to open the order.</p>
    {!supported && <p className="modal-copy">Use a browser that supports push on a secure connection. On iPhone or iPad, add Kinmel to your Home Screen and open it from there.</p>}
    {setup && <p className="modal-copy"><strong>{subscription ? 'Alerts are on for this device' : 'Alerts are off for this device'}</strong></p>}
    {setup?.emailBackup && <p className="modal-copy">A backup copy goes to the warehouse inbox.</p>}
    {supported && !setup && !error && <p role="status" className="modal-copy">Checking this device…</p>}
    {error && <p role="alert" className="seller-action-error">{error}</p>}
    {status && <p role="status" className="modal-copy">{status}</p>}
    {setup && <div className="modal-actions">
      {subscription ? <>
        <button className="button secondary" type="button" onClick={() => change('disable')} disabled={busy}>Turn off on this device</button>
        <button className="button primary" type="button" onClick={() => change('test')} disabled={busy}>Send test alert</button>
      </> : <button className="button primary" type="button" onClick={() => change('enable')} disabled={busy}>Enable on this device</button>}
    </div>}
  </Dialog>
}
