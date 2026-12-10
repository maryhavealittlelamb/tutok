// Thin wrapper around fetch for the Tutok API. The login cookie is sent automatically (same origin).
async function request(method, path, body, opts = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      keepalive: opts.keepalive, // lets a request finish even while the page is being hidden or closed
    });
  } catch {
    const err = new Error("Can't reach Tutok. Check your internet connection.");
    err.status = 0;
    err.offline = true;
    throw err;
  }
  if (res.status === 204) return null;
  let data = null;
  try {
    data = await res.json();
  } catch {
    // not JSON
  }
  if (!res.ok) {
    const err = new Error(data?.error || "Something went wrong. Please try again.");
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request("GET", path),
  post: (path, body = {}, opts) => request("POST", path, body, opts),
  patch: (path, body) => request("PATCH", path, body),
  put: (path, body) => request("PUT", path, body),
  del: (path) => request("DELETE", path),
};
