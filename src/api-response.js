export async function readApiResponse(response, fallback) {
  const unavailable = 'The ordering service is unavailable. Please try again shortly.'
  let data
  try {
    data = await response.json()
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw Object.assign(new Error(unavailable), { status: response.status })
  }
  if (!response.ok) {
    throw Object.assign(new Error(data?.error || fallback), { status: response.status, details: data?.details })
  }
  return data
}
