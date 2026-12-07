import { useEffect, useState } from 'react';
import { api } from './api';
import './App.css';

const AREAS = [
  'Hebbal', 'Whitefield', 'Electronic City', 'Koramangala',
  'Indiranagar', 'Jayanagar', 'Malleshwaram', 'Yelahanka',
  'Rajajinagar', 'Marathahalli', 'HSR Layout',
  'Banashankari', 'MG Road', 'Vijayanagar'
];

const STATUS_OPTIONS = [
  'Under Review', 'Responder Assigned',
  'Responder On The Way', 'Responder Arrived',
  'Patient Transported', 'At Hospital',
  'Assessment In Progress', 'Treatment In Progress',
  'Discharged', 'Follow-up Required',
  'Completed', 'Cancelled'
];

export default function App() {
  const [screen, setScreen] = useState('intro');
  const [authMode, setAuthMode] = useState('login');
  const [portal, setPortal] = useState('citizen');
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({
    full_name: '', email: '', phone: '', password: ''
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [department, setDepartment] = useState('ambulance');
  const [location, setLocation] = useState(null);
  const [area, setArea] = useState('Hebbal');
  const [description, setDescription] = useState('');
  const [requests, setRequests] = useState([]);
  const [selected, setSelected] = useState(null);
  const [updates, setUpdates] = useState([]);
  const [patientUpdates, setPatientUpdates] = useState([]);
  const [responders, setResponders] = useState([]);
  const [responderId, setResponderId] = useState('');
  const [hospitalName, setHospitalName] = useState('Demo Bengaluru Hospital');
  const [status, setStatus] = useState('Under Review');
  const [statusNote, setStatusNote] = useState('');
  const [patientType, setPatientType] = useState('Assessment In Progress');
  const [patientNote, setPatientNote] = useState('');
  const [chat, setChat] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [nonEmergencyType, setNonEmergencyType] = useState('Street lighting');
  const [nonEmergencyDescription, setNonEmergencyDescription] = useState('');
  const [nonEmergencySubmitted, setNonEmergencySubmitted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setScreen('auth'), 2300);
    return () => clearTimeout(timer);
  }, []);

  function changeForm(key, value) {
    setForm(old => ({ ...old, [key]: value }));
  }

  function logout() {
    sessionStorage.removeItem('surakshaToken');
    setUser(null);
    setSelected(null);
    setRequests([]);
    setScreen('auth');
    setError('');
  }

  async function submitAuth(e) {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      if (authMode === 'signup') {
        await api('/auth/register', {
          method: 'POST',
          body: JSON.stringify(form)
        });

        setAuthMode('login');
        setError('Account created. Please log in.');
      } else {
        const result = await api('/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: form.email,
            password: form.password
          })
        });

        sessionStorage.setItem('surakshaToken', result.access_token);
        setUser(result.user);

        setScreen(
          result.user.role === 'citizen'
            ? 'citizenHome'
            : 'adminHome'
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadCitizenRequests() {
    try {
      setRequests(await api('/emergency/mine'));
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadAdminRequests() {
    try {
      setRequests(await api('/emergency/department'));
    } catch (err) {
      setError(err.message);
    }
  }

  async function detectLocation() {
    setError('');

    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      pos => setLocation({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy)
      }),
      () => setError('Location permission was not granted. You can still select your area manually.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function createEmergency(e) {
    e.preventDefault();
    setError('');

    if (!location) {
      setError('Please detect your location first.');
      return;
    }

    setBusy(true);

    try {
      const result = await api('/emergency/create', {
        method: 'POST',
        body: JSON.stringify({
          department,
          description,
          latitude: location.latitude,
          longitude: location.longitude,
          area,
          city: 'Bengaluru'
        })
      });

      setSelected(result);
      setChat([]);
      await loadCitizenRequests();
      setScreen('tracking');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function openCase(item) {
    setError('');

    try {
      const details = await api(`/emergency/${item.request_id}`);
      setSelected(details);

      setUpdates(
        await api(`/emergency/${item.request_id}/updates`)
      );

      if (
        user?.role === 'citizen' ||
        user?.role === 'hospital_admin' ||
        user?.role === 'super_admin'
      ) {
        try {
          setPatientUpdates(
            await api(`/emergency/${item.request_id}/patient-updates`)
          );
        } catch {
          setPatientUpdates([]);
        }
      } else {
        setPatientUpdates([]);
      }

      if (user?.role !== 'citizen') {
        const dept = details.department === 'ambulance'
          ? 'ambulance'
          : details.department;

        try {
          setResponders(await api(`/responders?department=${dept}`));
        } catch {
          setResponders([]);
        }
      }

      setScreen('caseDetails');
    } catch (err) {
      setError(err.message);
    }
  }

  async function refreshSelected() {
    if (!selected) return;

    const details = await api(`/emergency/${selected.request_id}`);
    setSelected(details);

    setUpdates(
      await api(`/emergency/${selected.request_id}/updates`)
    );

    try {
      setPatientUpdates(
        await api(`/emergency/${selected.request_id}/patient-updates`)
      );
    } catch {
      setPatientUpdates([]);
    }
  }

  async function assignResponder(e) {
    e.preventDefault();

    try {
      await api(`/emergency/${selected.request_id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          responder_id: Number(responderId),
          hospital_name: selected.department === 'ambulance'
            ? hospitalName
            : null
        })
      });

      await refreshSelected();
      setError('Demo responder assigned successfully.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateCase(e) {
    e.preventDefault();

    try {
      await api(`/emergency/${selected.request_id}/status`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          note: statusNote
        })
      });

      setStatusNote('');
      await refreshSelected();
      setError('Case status updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function addPatientUpdate(e) {
    e.preventDefault();

    try {
      await api(`/emergency/${selected.request_id}/patient-updates`, {
        method: 'POST',
        body: JSON.stringify({
          update_type: patientType,
          note: patientNote
        })
      });

      setPatientNote('');
      await refreshSelected();
      setError('Patient update shared with the citizen.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendChat(e) {
    e.preventDefault();

    if (!chatInput.trim() || !selected) return;

    const message = chatInput;

    setChat(old => [...old, { from: 'you', text: message }]);
    setChatInput('');

    try {
      const result = await api(`/emergency/${selected.request_id}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message })
      });

      setChat(old => [...old, {
        from: 'assistant',
        text: result.reply
      }]);
    } catch (err) {
      setChat(old => [...old, {
        from: 'assistant',
        text: err.message
      }]);
    }
  }

  useEffect(() => {
    if (!selected || !['tracking', 'caseDetails'].includes(screen)) {
      return;
    }

    const timer = setInterval(() => {
      refreshSelected().catch(() => {});
    }, 8000);

    return () => clearInterval(timer);
  }, [screen, selected?.request_id]);

  // INTRO SCREEN
  if (screen === 'intro') {
    return (
      <div className="intro">
        <div className="intro-content">
          <div className="intro-mark"><span>✚</span></div>
          <h1>SURAKSHA SETU</h1>
          <p>Your Safety. Our Priority.</p>
          <div className="intro-loader">
            <div className="intro-loader-bar"></div>
          </div>
          <small>CONNECTING YOUR SAFETY NETWORK</small>
        </div>
      </div>
    );
  }

  // LOGIN SCREEN
  if (screen === 'auth') {
    return (
      <div className="auth-shell">
        <section className="auth-brand">
          <div className="brand"><span>✚</span> SURAKSHA SETU</div>
          <div>
            <small>YOUR CITY. YOUR SAFETY NETWORK.</small>
            <h1>Help is closer<br />than you think.</h1>
            <p>A connected citizen safety and emergency case update platform for Bengaluru.</p>
          </div>
          <footer>Stay Alert · Stay Safe · Stay Connected</footer>
        </section>

        <section className="auth-panel">
          <div className="auth-card">
            <div className="portal-toggle">
              <button
                className={portal === 'citizen' ? 'selected' : ''}
                onClick={() => {
                  setPortal('citizen');
                  setAuthMode('login');
                }}
              >
                Citizen
              </button>
              <button
                className={portal === 'admin' ? 'selected' : ''}
                onClick={() => {
                  setPortal('admin');
                  setAuthMode('login');
                }}
              >
                Department Admin
              </button>
            </div>

            <h2>{authMode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="muted">
              {portal === 'admin'
                ? 'Sign in with your department account.'
                : 'Sign in or create a citizen account.'}
            </p>

            <div className="tabs">
              <button
                className={authMode === 'login' ? 'active' : ''}
                onClick={() => setAuthMode('login')}
              >
                Login
              </button>

              {portal === 'citizen' && (
                <button
                  className={authMode === 'signup' ? 'active' : ''}
                  onClick={() => setAuthMode('signup')}
                >
                  Sign up
                </button>
              )}
            </div>

            <form onSubmit={submitAuth}>
              {authMode === 'signup' && (
                <>
                  <label>Full name</label>
                  <input
                    required
                    value={form.full_name}
                    onChange={e => changeForm('full_name', e.target.value)}
                    placeholder="Your full name"
                  />

                  <label>Phone number</label>
                  <input
                    required
                    value={form.phone}
                    onChange={e => changeForm('phone', e.target.value)}
                    placeholder="10-digit phone number"
                  />
                </>
              )}

              <label>Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={e => changeForm('email', e.target.value)}
                placeholder="name@example.com"
              />

              <label>Password</label>
              <input
                required
                type="password"
                value={form.password}
                onChange={e => changeForm('password', e.target.value)}
                placeholder="At least 8 characters"
              />

              <button className="primary full" disabled={busy}>
                {busy
                  ? 'Please wait…'
                  : authMode === 'login'
                    ? 'Sign in →'
                    : 'Create account →'}
              </button>
            </form>

            {error && <p className="notice">{error}</p>}

            <p className="fine">
              Prototype only. No real emergency dispatch or official department integration is active.
            </p>
          </div>
        </section>
      </div>
    );
  }

  const nav = (
    <header className="topbar">
      <div className="brand"><span>✚</span> SURAKSHA SETU</div>
      <div className="top-actions">
        <span>{user?.full_name} · {user?.role?.replace('_', ' ')}</span>
        <button className="outline" onClick={logout}>Log out</button>
      </div>
    </header>
  );

  // CITIZEN DASHBOARD
  if (screen === 'citizenHome') {
    return (
      <div className="app-page">
        {nav}
        <main className="wrap">
          <div className="page-heading">
            <div>
              <small>CITIZEN SAFETY PORTAL · BENGALURU</small>
              <h1>How can we help today?</h1>
              <p>Choose the service you need. Your submitted cases and updates stay in one place.</p>
            </div>
          </div>

          <div className="choice-grid">
            <button
              className="choice emergency-choice"
              onClick={() => setScreen('emergencyForm')}
            >
              <span className="choice-icon">🚨</span>
              <small>IMMEDIATE ASSISTANCE</small>
              <h2>Emergency</h2>
              <p>Police, ambulance or fire assistance for urgent situations.</p>
              <b>Start emergency request →</b>
            </button>

            <button
              className="choice non-choice"
              onClick={() => {
                setError('');
                setNonEmergencySubmitted(false);
                setScreen('nonEmergency');
              }}
            >
              <span className="choice-icon">▤</span>
              <small>GENERAL ASSISTANCE</small>
              <h2>Non-Emergency</h2>
              <p>Submit a general civic or safety concern for follow-up.</p>
              <b>Report a concern →</b>
            </button>
          </div>

          <section className="section">
            <div className="section-title">
              <div>
                <small>YOUR ACTIVITY</small>
                <h2>My requests</h2>
              </div>
              <button className="outline" onClick={loadCitizenRequests}>
                Refresh
              </button>
            </div>

            <RequestList requests={requests} onOpen={openCase} />
          </section>

          {error && <p className="notice">{error}</p>}
        </main>
      </div>
    );
  }

  // NON-EMERGENCY SCREEN
  if (screen === 'nonEmergency') {
    return (
      <div className="app-page">
        {nav}
        <main className="wrap narrow">
          <button className="back" onClick={() => setScreen('citizenHome')}>
            ← Back to dashboard
          </button>

          <small className="eyebrow">GENERAL ASSISTANCE</small>
          <h1>Non-Emergency Services</h1>
          <p className="muted">
            Report a general civic or safety concern that does not need immediate emergency response.
          </p>

          {!nonEmergencySubmitted ? (
            <form
              className="form-card"
              onSubmit={e => {
                e.preventDefault();
                setNonEmergencySubmitted(true);
              }}
            >
              <h2>What would you like to report?</h2>

              <label>Complaint category</label>
              <select
                value={nonEmergencyType}
                onChange={e => setNonEmergencyType(e.target.value)}
              >
                <option>Street lighting</option>
                <option>Road safety</option>
                <option>Public infrastructure</option>
                <option>General safety concern</option>
                <option>Other complaint</option>
              </select>

              <label>Describe your concern</label>
              <textarea
                required
                minLength={10}
                value={nonEmergencyDescription}
                onChange={e => setNonEmergencyDescription(e.target.value)}
                placeholder="Tell us what happened and where..."
              />

              <div className="safety-warning">
                This form is for non-urgent concerns only. If you are in immediate danger, call India's emergency number <b>112</b> directly.
              </div>

              <button className="primary full">
                Submit demo complaint →
              </button>

              <p className="fine">
                Demo interface only: this complaint is not sent to a department or saved to the backend yet.
              </p>
            </form>
          ) : (
            <section className="form-card submitted-card">
              <div className="submitted-icon">✓</div>
              <h2>Demo complaint recorded on this screen</h2>
              <p><b>Category:</b> {nonEmergencyType}</p>
              <p>{nonEmergencyDescription}</p>
              <p className="fine">
                This is only a frontend demonstration. No complaint has been transmitted or stored.
              </p>
              <button
                className="primary"
                onClick={() => {
                  setNonEmergencyDescription('');
                  setScreen('citizenHome');
                }}
              >
                Return to dashboard
              </button>
            </section>
          )}
        </main>
      </div>
    );
  }

  // EMERGENCY FORM
  if (screen === 'emergencyForm') {
    return (
      <div className="app-page">
        {nav}
        <main className="wrap narrow">
          <button className="back" onClick={() => setScreen('citizenHome')}>
            ← Back to dashboard
          </button>

          <small className="eyebrow">EMERGENCY ASSISTANCE</small>
          <h1>What kind of help do you need?</h1>
          <p className="muted">
            Choose a department. This prototype records a demo request only; it does not contact 112 or dispatch responders.
          </p>

          <form className="form-card" onSubmit={createEmergency}>
            <div className="department-grid">
              {[
                ['police', '🚔', 'Police'],
                ['ambulance', '🚑', 'Ambulance'],
                ['fire', '🚒', 'Fire department']
              ].map(([key, icon, label]) => (
                <button
                  type="button"
                  key={key}
                  className={`department ${department === key ? 'chosen' : ''}`}
                  onClick={() => setDepartment(key)}
                >
                  <span>{icon}</span>
                  <b>{label}</b>
                  <small>{department === key ? 'Selected' : 'Select'}</small>
                </button>
              ))}
            </div>

            <label>What happened? (optional)</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Briefly describe the situation…"
            />

            <div className="location-box">
              <div>
                <b>📍 Your location</b>
                <p>
                  {location
                    ? `GPS detected · ±${location.accuracy} m`
                    : 'Location has not been detected yet'}
                </p>
                {location && (
                  <small>
                    {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                  </small>
                )}
              </div>
              <button type="button" className="outline" onClick={detectLocation}>
                Use my location
              </button>
            </div>

            <label>Area in Bengaluru</label>
            <select value={area} onChange={e => setArea(e.target.value)}>
              {AREAS.map(x => <option key={x}>{x}</option>)}
            </select>

            <div className="safety-warning">
              If you are in immediate danger, call India's emergency number <b>112</b> directly. This prototype does not place calls.
            </div>

            <button className="primary full" disabled={busy}>
              {busy ? 'Creating demo request…' : 'Create demo request →'}
            </button>

            {error && <p className="notice">{error}</p>}
          </form>
        </main>
      </div>
    );
  }

  // TRACKING SCREEN
  if (screen === 'tracking') {
    return (
      <div className="app-page">
        {nav}
        <main className="wrap">
          <button className="back" onClick={() => setScreen('citizenHome')}>
            ← Dashboard
          </button>

          <div className="tracking-head">
            <div>
              <small>DEMO REQUEST CREATED</small>
              <h1>Request SS-{String(selected?.request_id).padStart(4, '0')}</h1>
              <p>Your request has been saved in the prototype. No emergency service has been contacted.</p>
            </div>
            <span className="status-pill">{selected?.status}</span>
          </div>

          <div className="detail-grid">
            <section className="panel">
              <h3>Request details</h3>
              <Info label="Department" value={selected?.department} />
              <Info label="Area" value={`${selected?.area}, ${selected?.city}`} />
              <Info
                label="Coordinates"
                value={`${selected?.latitude?.toFixed(5)}, ${selected?.longitude?.toFixed(5)}`}
              />
              <Info label="Emergency number" value="112 (call directly if urgent)" />
              <a
                className="map-link"
                target="_blank"
                rel="noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${selected?.latitude}&mlon=${selected?.longitude}#map=16/${selected?.latitude}/${selected?.longitude}`}
              >
                View location on map ↗
              </a>
            </section>

            <section className="panel">
              <h3>Case timeline</h3>
              <Timeline updates={updates} />
              <button className="outline" onClick={refreshSelected}>
                Refresh updates
              </button>
            </section>
          </div>

          <div className="detail-grid">
            <ChatBox
              chat={chat}
              input={chatInput}
              setInput={setChatInput}
              onSend={sendChat}
            />

            <section className="panel">
              <h3>Patient / hospital updates</h3>
              {patientUpdates.length ? patientUpdates.map(x => (
                <div className="update-row" key={x.patient_update_id}>
                  <b>{x.update_type}</b>
                  <p>{x.note}</p>
                  <small>{new Date(x.created_at).toLocaleString()}</small>
                </div>
              )) : (
                <p className="muted">
                  Hospital updates will appear here if this demo case is assigned to a hospital workflow.
                </p>
              )}
            </section>
          </div>
        </main>
      </div>
    );
  }

  // ADMIN DASHBOARD
  if (screen === 'adminHome') {
    return (
      <div className="app-page">
        {nav}
        <main className="wrap">
          <div className="page-heading">
            <div>
              <small>DEPARTMENT WORKSPACE · DEMO</small>
              <h1>
                {user?.role === 'super_admin'
                  ? 'Platform overview'
                  : `${user?.department || 'Department'} dashboard`}
              </h1>
              <p>Only cases available to your role are listed here.</p>
            </div>
            <button className="primary" onClick={loadAdminRequests}>
              Refresh cases
            </button>
          </div>

          <div className="stats">
            <div>
              <small>VISIBLE CASES</small>
              <strong>{requests.length}</strong>
            </div>
            <div>
              <small>ACTIVE CASES</small>
              <strong>
                {requests.filter(x =>
                  !['Completed', 'Cancelled', 'Discharged'].includes(x.status)
                ).length}
              </strong>
            </div>
            <div>
              <small>DEMO MODE</small>
              <strong>ON</strong>
            </div>
          </div>

          <section className="section">
            <div className="section-title">
              <h2>Incoming / assigned cases</h2>
              <button className="outline" onClick={loadAdminRequests}>
                Load cases
              </button>
            </div>
            <RequestList requests={requests} onOpen={openCase} />
          </section>

          {error && <p className="notice">{error}</p>}
          <p className="fine">
            Hospital accounts only see ambulance cases after they have been routed/assigned in this prototype. Real department access requires formal authorization and integration.
          </p>
        </main>
      </div>
    );
  }

  // CASE DETAILS
  if (screen === 'caseDetails' && selected) {
    return (
      <div className="app-page">
        {nav}
        <main className="wrap">
          <button
            className="back"
            onClick={() => setScreen(user?.role === 'citizen' ? 'citizenHome' : 'adminHome')}
          >
            ← Back
          </button>

          <div className="tracking-head">
            <div>
              <small>CASE SS-{String(selected.request_id).padStart(4, '0')}</small>
              <h1>{selected.department.toUpperCase()} · {selected.area}</h1>
              <p>{selected.citizen_name} · {selected.citizen_phone} · {selected.city}</p>
            </div>
            <span className="status-pill">{selected.status}</span>
          </div>

          <div className="detail-grid">
            <section className="panel">
              <h3>Incident details</h3>
              <Info label="Description" value={selected.description || 'No description provided'} />
              <Info label="Location" value={`${selected.latitude}, ${selected.longitude}`} />
              <a
                className="map-link"
                target="_blank"
                rel="noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${selected.latitude}&mlon=${selected.longitude}#map=16/${selected.latitude}/${selected.longitude}`}
              >
                Open map ↗
              </a>

              {selected.responder && (
                <div className="responder">
                  <h3>Assigned demo responder</h3>
                  <Info label="Name" value={selected.responder.name} />
                  <Info label="Role" value={selected.responder.designation} />
                  <Info label="Vehicle ID" value={selected.responder.vehicle_id} />
                  <p className="fine">
                    Fictional prototype responder; not a real dispatched officer or driver.
                  </p>
                </div>
              )}
            </section>

            <section className="panel">
              <h3>Case history</h3>
              <Timeline updates={updates} />
              <button className="outline" onClick={refreshSelected}>Refresh</button>
            </section>
          </div>

          {user?.role !== 'citizen' && (
            <div className="detail-grid">
              <section className="panel">
                <h3>Update case</h3>
                <form onSubmit={updateCase}>
                  <label>Status</label>
                  <select value={status} onChange={e => setStatus(e.target.value)}>
                    {STATUS_OPTIONS.map(x => <option key={x}>{x}</option>)}
                  </select>

                  <label>Update note</label>
                  <textarea
                    value={statusNote}
                    onChange={e => setStatusNote(e.target.value)}
                    placeholder="Enter an update visible to the citizen"
                  />
                  <button className="primary">Publish update</button>
                </form>
              </section>

              {user?.role === 'super_admin' && (
                <section className="panel">
                  <h3>Assign demo responder</h3>
                  <form onSubmit={assignResponder}>
                    <label>Available responder</label>
                    <select
                      value={responderId}
                      onChange={e => setResponderId(e.target.value)}
                      required
                    >
                      <option value="">Choose responder</option>
                      {responders.map(r => (
                        <option key={r.responder_id} value={r.responder_id}>
                          {r.name} · {r.vehicle_id}
                        </option>
                      ))}
                    </select>

                    {selected.department === 'ambulance' && (
                      <>
                        <label>Receiving hospital name</label>
                        <input
                          value={hospitalName}
                          onChange={e => setHospitalName(e.target.value)}
                          required
                        />
                      </>
                    )}

                    <button className="primary">Assign responder</button>
                  </form>
                </section>
              )}

              {(user?.role === 'hospital_admin' || user?.role === 'super_admin') &&
                selected.department === 'ambulance' && (
                  <section className="panel">
                    <h3>Hospital / patient update</h3>
                    <form onSubmit={addPatientUpdate}>
                      <label>Update type</label>
                      <select
                        value={patientType}
                        onChange={e => setPatientType(e.target.value)}
                      >
                        {[
                          'Patient Received',
                          'Initial Assessment',
                          'Doctor Consultation',
                          'Assessment In Progress',
                          'Treatment In Progress',
                          'Medical Report Available',
                          'Follow-up Required',
                          'Discharged'
                        ].map(x => <option key={x}>{x}</option>)}
                      </select>

                      <label>Update details</label>
                      <textarea
                        required
                        value={patientNote}
                        onChange={e => setPatientNote(e.target.value)}
                        placeholder="Share an approved patient update"
                      />

                      <button className="primary">Share patient update</button>
                    </form>

                    <div className="patient-list">
                      {patientUpdates.map(x => (
                        <div className="update-row" key={x.patient_update_id}>
                          <b>{x.update_type}</b>
                          <p>{x.note}</p>
                          <small>{new Date(x.created_at).toLocaleString()}</small>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
            </div>
          )}

          {error && <p className="notice">{error}</p>}
        </main>
      </div>
    );
  }

  return (
    <div className="intro">
      <h1>Suraksha Setu</h1>
      <p>Loading…</p>
    </div>
  );
}

// REUSABLE COMPONENTS

function RequestList({ requests, onOpen }) {
  if (!requests.length) {
    return (
      <div className="empty">
        No cases loaded yet. Press refresh to fetch records.
      </div>
    );
  }

  return (
    <div className="request-list">
      {requests.map(x => (
        <button
          className="request-row"
          key={x.request_id}
          onClick={() => onOpen(x)}
        >
          <div>
            <b>SS-{String(x.request_id).padStart(4, '0')} · {x.department}</b>
            <p>
              {x.area}, {x.city} · {new Date(x.created_at).toLocaleString()}
            </p>
          </div>
          <span className="status-pill">{x.status}</span>
        </button>
      ))}
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <b>{value || '—'}</b>
    </div>
  );
}

function Timeline({ updates }) {
  return (
    <div className="timeline">
      {updates.length ? updates.map(x => (
        <div className="timeline-item" key={x.update_id}>
          <i />
          <div>
            <b>{x.status}</b>
            <p>{x.note}</p>
            <small>{new Date(x.created_at).toLocaleString()}</small>
          </div>
        </div>
      )) : (
        <p className="muted">No updates yet.</p>
      )}
    </div>
  );
}

function ChatBox({ chat, input, setInput, onSend }) {
  return (
    <section className="panel chat-panel">
      <h3>Suraksha Support Assistant</h3>
      <p className="fine">
        Scripted prototype support only. Not a medical professional or emergency dispatcher.
      </p>

      <div className="chat-messages">
        {chat.length ? chat.map((x, i) => (
          <div className={`bubble ${x.from}`} key={i}>
            {x.text}
          </div>
        )) : (
          <div className="bubble assistant">
            Hello. I can offer calm, general support while you contact the appropriate emergency service. If you are in immediate danger, call 112 directly.
          </div>
        )}
      </div>

      <form className="chat-form" onSubmit={onSend}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Type a message…"
        />
        <button className="primary">Send</button>
      </form>
    </section>
  );
}