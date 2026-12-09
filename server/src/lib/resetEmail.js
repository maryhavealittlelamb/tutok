export function resetEmail({ username, link }) {
  return {
    subject: "Reset your Tutok password",
    text: `Hi ${username},

Someone asked to reset the password for your Tutok account. To choose a new password, open this link within 1 hour:

${link}

If you didn't ask for this, you can ignore this email. Your password stays the same.
`,
  };
}
