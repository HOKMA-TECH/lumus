import nodemailer from 'nodemailer'

export function createProductionMailer({ url, from, production = process.env.NODE_ENV === 'production', transport }) {
  if (!from) throw Object.assign(new Error('MAIL_FROM ausente.'), { code: 'mail_from' })
  const parsed = new URL(url)
  if (production && parsed.protocol !== 'smtps:') {
    throw Object.assign(new Error('Produção exige SMTP com TLS.'), { code: 'mail_tls' })
  }
  const sender = transport || nodemailer.createTransport(url)
  return {
    async send({ to, subject, text }) {
      await sender.sendMail({
        from,
        to,
        subject,
        text,
        envelope: { from, to }
      })
    }
  }
}
