type Phone = { countryCode: string; number: string };

/** Used only as a React key. Never persist contact details or include them in a request URL. */
export function registrationCodeKey(value: {
  guardian: boolean;
  username: string;
  guardianPhone: Phone;
  channel: 'SMS' | 'EMAIL';
  phone: Phone;
  email: string;
}) {
  if (!value.guardian && value.channel === 'EMAIL') return 'email:' + value.email.trim();
  const phone = value.guardian ? value.guardianPhone : value.phone;
  const scope = value.guardian ? 'guardian:' + value.username.trim().toLowerCase() : 'self';
  return [scope, phone.countryCode, phone.number.trim()].join(':');
}
