import { useEffect, useMemo, useRef, useState } from "react";
import {
  createCredential,
  deleteCredential,
  getClient,
  getMe,
  listClients,
  listCredentials,
  listStaff,
  revealPassword,
  startSession,
  updateCredential,
} from "./api.js";
import {
  displayPassword,
  shouldIgnoreReveal,
  startRevealTimer,
} from "./revealState.js";

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (!copied) {
      throw new Error("Could not copy this password.");
    }
  }
}

const emptyForm = {
  portalName: "",
  loginUrl: "",
  username: "",
  password: "",
};

export default function App() {
  const [staffOptions, setStaffOptions] = useState([]);
  const [session, setSession] = useState(null);
  const [bootError, setBootError] = useState("");
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState("");
  const [client, setClient] = useState(null);
  const [credentials, setCredentials] = useState([]);
  const [pageState, setPageState] = useState("loading");
  const [pageError, setPageError] = useState("");
  const [formMode, setFormMode] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState(null);
  const [copiedId, setCopiedId] = useState("");
  const [actionError, setActionError] = useState("");

  const clientIdRef = useRef(clientId);
  const revealTimer = useRef(null);
  const revealAbort = useRef(null);

  clientIdRef.current = clientId;

  useEffect(() => {
    listStaff()
      .then((data) => setStaffOptions(Array.isArray(data.staff) ? data.staff : []))
      .catch(() => setBootError("Could not load demo staff. Is the API running?"));

    getMe()
      .then((data) => setSession(data?.staff ? data : null))
      .catch(() => setSession(null));
  }, []);

  useEffect(() => {
    if (!session) return;

    setPageState("loading");
    listClients()
      .then((data) => {
        setClients(data.clients);
        if (data.clients[0]) {
          setClientId((current) => current || data.clients[0].id);
        } else {
          setPageState("empty");
        }
      })
      .catch((error) => {
        setPageState(error.status === 403 ? "denied" : "error");
        setPageError(error.message);
      });
  }, [session]);

  useEffect(() => {
    if (!session || !clientId) return;
    loadClientPage(clientId);
    return () => hidePassword();
  }, [session, clientId]);

  const firmName = session?.firm?.name || "";

  const selectedClientName = useMemo(() => {
    return clients.find((item) => item.id === clientId)?.name || client?.name || "";
  }, [clients, clientId, client]);

  async function chooseStaff(staffId) {
    setBootError("");
    try {
      await startSession(staffId);
      const me = await getMe();
      setClientId("");
      setClient(null);
      setCredentials([]);
      setSession(me);
    } catch (error) {
      setBootError(error.message);
    }
  }

  async function loadClientPage(nextClientId) {
    hidePassword();
    setCredentials([]);
    setClient(null);
    setPageState("loading");
    setPageError("");
    setActionError("");
    setFormMode(null);
    setSaveError("");

    try {
      const clientData = await getClient(nextClientId);
      if (clientIdRef.current !== nextClientId) return;
      setClient(clientData.client);
      await refreshCredentials(nextClientId);
    } catch (error) {
      if (clientIdRef.current !== nextClientId) return;
      setCredentials([]);
      setPageState(error.status === 403 ? "denied" : "error");
      setPageError(error.message);
    }
  }

  async function refreshCredentials(nextClientId) {
    try {
      const credentialData = await listCredentials(nextClientId);
      if (clientIdRef.current !== nextClientId) return;
      setCredentials(credentialData.credentials);
      setPageState(credentialData.credentials.length ? "ready" : "empty");
    } catch (error) {
      if (clientIdRef.current !== nextClientId) return;
      setCredentials([]);
      setPageState(error.status === 403 ? "denied" : "error");
      setPageError(error.message);
    }
  }

  function hidePassword() {
    if (revealTimer.current) {
      clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    if (revealAbort.current) {
      revealAbort.current.abort();
      revealAbort.current = null;
    }
    setRevealed(null);
  }

  function openAddForm() {
    setForm(emptyForm);
    setEditingId("");
    setFormMode("add");
    setSaveError("");
  }

  function openEditForm(credential) {
    setForm({
      portalName: credential.portalName,
      loginUrl: credential.loginUrl,
      username: credential.username,
      password: "",
    });
    setEditingId(credential.id);
    setFormMode("edit");
    setSaveError("");
  }

  async function saveForm(event) {
    event.preventDefault();
    setSaving(true);
    setSaveError("");

    try {
      if (formMode === "add") {
        await createCredential(clientId, form);
      } else {
        const payload = {
          portalName: form.portalName,
          loginUrl: form.loginUrl,
          username: form.username,
        };
        if (form.password.trim()) payload.password = form.password;
        await updateCredential(editingId, payload);
      }

      setFormMode(null);
      await refreshCredentials(clientId);
    } catch (error) {
      setSaveError(error.message || "Could not save this credential.");
    } finally {
      setSaving(false);
    }
  }

  async function removeCredential(credential) {
    const confirmed = window.confirm(`Delete the ${credential.portalName} login?`);
    if (!confirmed) return;

    try {
      await deleteCredential(credential.id);
      hidePassword();
      await refreshCredentials(clientId);
    } catch (error) {
      setActionError(error.message || "Could not delete this credential.");
    }
  }

  async function reveal(credentialId) {
    if (revealTimer.current) {
      clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    if (revealAbort.current) {
      revealAbort.current.abort();
    }

    const requestClientId = clientIdRef.current;
    const controller = new AbortController();
    revealAbort.current = controller;
    setActionError("");

    try {
      const data = await revealPassword(credentialId, controller.signal);
      if (
        shouldIgnoreReveal({
          requestClientId,
          activeClientId: clientIdRef.current,
          aborted: controller.signal.aborted,
        })
      ) {
        return;
      }

      setRevealed({ id: credentialId, password: data.password });
      revealTimer.current = startRevealTimer(() => {
        setRevealed(null);
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      setActionError(error.message || "Could not reveal this password.");
    }
  }

  async function copyPassword(credentialId) {
    const requestClientId = clientIdRef.current;
    setActionError("");
    try {
      const data = await revealPassword(credentialId);
      if (requestClientId !== clientIdRef.current) return;
      await writeClipboard(data.password);
      setCopiedId(credentialId);
      setTimeout(() => setCopiedId(""), 1500);
    } catch (error) {
      setActionError(error.message || "Could not copy this password.");
    }
  }

  if (!session?.staff) {
    return (
      <div className="signin">
        <p className="crumb">AccruSys demo</p>
        <h1>Choose a staff identity</h1>
        <p className="muted">
          The API keeps the selected staff member on the server. Use this to
          check firm access with the seeded accounts.
        </p>
        {bootError ? <p className="banner error">{bootError}</p> : null}
        <label>
          Staff member
          <select
            defaultValue=""
            onChange={(event) => {
              if (event.target.value) chooseStaff(event.target.value);
            }}
          >
            <option value="" disabled>
              Select staff
            </option>
            {staffOptions.map((staff) => (
              <option key={staff.id} value={staff.id}>
                {staff.name} · {staff.email} · {staff.firmName}
                {staff.canManageCredentials ? "" : " · no credential access"}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          Accru<span>Sys</span>
        </div>
        <div className="staff-switch">
          <span>
            {session.staff.name} · {firmName}
          </span>
          <select
            value={session.staff.id}
            onChange={(event) => chooseStaff(event.target.value)}
          >
            {staffOptions.map((staff) => (
              <option key={staff.id} value={staff.id}>
                {staff.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <h2>Clients</h2>
          {clients.map((item) => (
            <button
              key={item.id}
              className={`client-link ${item.id === clientId ? "active" : ""}`}
              onClick={() => setClientId(item.id)}
            >
              {item.name}
            </button>
          ))}
        </aside>

        <main className="main">
          <p className="crumb">
            {firmName} / Clients
          </p>
          <h1>{selectedClientName || "Client"}</h1>
          <div className="tabs">
            <button className="tab" type="button">
              Credentials
            </button>
          </div>

          <section className="card">
            <div className="card-head">
              <div>
                <h2>Portal logins</h2>
                <p>Access details for this client.</p>
              </div>
              {session.staff.canManageCredentials && pageState !== "denied" ? (
                <button className="primary" type="button" onClick={openAddForm}>
                  Add credential
                </button>
              ) : null}
            </div>

            {formMode ? (
              <form className="form-panel" onSubmit={saveForm}>
                <div className="form-grid">
                  <label>
                    Portal name
                    <input
                      value={form.portalName}
                      onChange={(event) =>
                        setForm({ ...form, portalName: event.target.value })
                      }
                      required
                    />
                  </label>
                  <label>
                    Login URL
                    <input
                      value={form.loginUrl}
                      onChange={(event) =>
                        setForm({ ...form, loginUrl: event.target.value })
                      }
                      required
                    />
                  </label>
                  <label>
                    Username
                    <input
                      value={form.username}
                      onChange={(event) =>
                        setForm({ ...form, username: event.target.value })
                      }
                      required
                    />
                  </label>
                  <label>
                    Password
                    <input
                      type="password"
                      value={form.password}
                      onChange={(event) =>
                        setForm({ ...form, password: event.target.value })
                      }
                      required={formMode === "add"}
                      placeholder={
                        formMode === "edit" ? "Leave blank to keep current password" : ""
                      }
                    />
                  </label>
                </div>
                {saveError ? <p className="banner error">{saveError}</p> : null}
                <div className="form-actions">
                  <button className="primary" type="submit" disabled={saving}>
                    {saving ? "Saving..." : "Save"}
                  </button>
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => setFormMode(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}

            {pageState === "loading" ? (
              <p className="state">Loading credentials...</p>
            ) : null}

            {pageState === "denied" ? (
              <p className="banner error">
                Permission denied. {pageError || "You cannot view this client's logins."}
              </p>
            ) : null}

            {pageState === "error" ? (
              <p className="banner error">{pageError || "Could not load credentials."}</p>
            ) : null}

            {actionError ? <p className="banner error">{actionError}</p> : null}

            {pageState === "empty" ? (
              <p className="empty">No portal logins saved for this client yet.</p>
            ) : null}

            {pageState === "ready" ? (
              <table>
                <thead>
                  <tr>
                    <th>Portal</th>
                    <th>Username</th>
                    <th>Password</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {credentials.map((credential) => (
                    <tr key={credential.id}>
                      <td>
                        <div className="portal-name">{credential.portalName}</div>
                        <div className="portal-url">{credential.loginUrl}</div>
                      </td>
                      <td>{credential.username}</td>
                      <td className="password-cell">
                        {displayPassword(revealed, credential.id)}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="ghost"
                            type="button"
                            onClick={() => {
                              if (revealed?.id === credential.id) {
                                hidePassword();
                              } else {
                                reveal(credential.id);
                              }
                            }}
                          >
                            {revealed?.id === credential.id ? "Hide" : "Reveal"}
                          </button>
                          <button
                            className="ghost copy-btn"
                            type="button"
                            onClick={() => copyPassword(credential.id)}
                          >
                            {copiedId === credential.id ? "Copied" : "Copy"}
                          </button>
                          <button
                            className="ghost"
                            type="button"
                            onClick={() => openEditForm(credential)}
                          >
                            Edit
                          </button>
                          <button
                            className="danger"
                            type="button"
                            onClick={() => removeCredential(credential)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </section>
        </main>
      </div>
    </div>
  );
}
