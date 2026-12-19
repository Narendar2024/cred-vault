async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Request failed");
    error.status = response.status;
    throw error;
  }
  return data;
}

export function listStaff() {
  return request("/api/staff");
}

export function startSession(staffId) {
  return request("/api/session", {
    method: "POST",
    body: JSON.stringify({ staffId }),
  });
}

export function getMe() {
  return request("/api/me");
}

export function listClients() {
  return request("/api/clients");
}

export function getClient(clientId) {
  return request(`/api/clients/${clientId}`);
}

export function listCredentials(clientId) {
  return request(`/api/clients/${clientId}/credentials`);
}

export function createCredential(clientId, payload) {
  return request(`/api/clients/${clientId}/credentials`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCredential(credentialId, payload) {
  return request(`/api/credentials/${credentialId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteCredential(credentialId) {
  return request(`/api/credentials/${credentialId}`, {
    method: "DELETE",
  });
}

export function revealPassword(credentialId, signal) {
  return request(`/api/credentials/${credentialId}/reveal`, {
    method: "POST",
    signal,
  });
}
