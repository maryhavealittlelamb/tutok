import pg from "pg";

// ssl: false (default), "true" (encrypted, server certificate not verified; fine for most hosted databases)
// or "verify" (encrypted and the certificate must be valid).
export function createPool(connectionString, ssl = false) {
  let options;
  if (ssl === "verify") options = { rejectUnauthorized: true };
  else if (ssl) options = { rejectUnauthorized: false };
  return new pg.Pool({ connectionString, max: 10, ssl: options });
}
