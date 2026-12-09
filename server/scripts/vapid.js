// Prints a new pair of keys for push notifications. Put them in your .env or your host's settings.
import * as webpush from "web-push";

const keys = webpush.generateVAPIDKeys();
console.log(`
Add these to your .env file (or your host's environment settings):

VAPID_PUBLIC_KEY=${keys.publicKey}
VAPID_PRIVATE_KEY=${keys.privateKey}
VAPID_SUBJECT=mailto:you@example.com

Keep the private key secret. If you change the keys later, people must turn notifications on again.
`);
