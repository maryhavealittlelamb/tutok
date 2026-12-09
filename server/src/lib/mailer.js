import nodemailer from "nodemailer";

// Sends email. With SMTP settings it uses them; in development without SMTP it prints the message instead,
// so you can click the reset link from your terminal. In production without SMTP, sending is off.
export function createMailer(config) {
  if (config.smtp) {
    const transport = nodemailer.createTransport(config.smtp);
    return {
      enabled: true,
      send: ({ to, subject, text }) => transport.sendMail({ from: config.mailFrom, to, subject, text }),
    };
  }
  if (!config.isProd) {
    return {
      enabled: true,
      send: async ({ to, subject, text }) => {
        console.log(`\n--- Email (development, not sent) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n-------------------------------------\n`);
      },
    };
  }
  return { enabled: false, send: async () => {} };
}
