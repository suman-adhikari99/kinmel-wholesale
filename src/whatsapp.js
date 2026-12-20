export function whatsappDraft(phone, message) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  let number = digits.startsWith('00') ? digits.slice(2) : digits;
  if (/^0[23478]\d{8}$/.test(digits)) {
    number = '61' + digits.slice(1);
  } else if (!phone?.trim().startsWith('+') && !digits.startsWith('00') && !/^61[23478]\d{8}$/.test(digits)) {
    return '';
  }
  return /^[1-9]\d{7,14}$/.test(number) ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : '';
}
