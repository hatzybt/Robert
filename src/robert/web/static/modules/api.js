export async function apiJson(url, options) {
  const resp = await fetch(url, options);
  let data = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  if (!resp.ok) {
    throw new Error((data && data.detail) || `Request failed (${resp.status})`);
  }
  if (data === null) {
    throw new Error("Expected JSON response from server.");
  }
  return data;
}
