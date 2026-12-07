import { useEffect, useState } from "react";
import "./App.css";

function App() {
  const [screen, setScreen] = useState("intro");
  const [mode, setMode] = useState("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [selectedService, setSelectedService] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setScreen("auth");
    }, 3000);

    return () => clearTimeout(timer);
  }, []);

  function handleSignup(e) {
    e.preventDefault();

    if (password !== confirmPassword) {
      alert("Passwords do not match!");
      return;
    }

    const user = {
      name,
      email,
      phone,
      password
    };

    localStorage.setItem("surakshaUser", JSON.stringify(user));

    alert("Account created successfully!");

    setMode("login");
    setPassword("");
    setConfirmPassword("");
  }

  function handleLogin(e) {
    e.preventDefault();

    const savedUser = JSON.parse(
      localStorage.getItem("surakshaUser")
    );

    if (
      savedUser &&
      savedUser.email === email &&
      savedUser.password === password
    ) {
      localStorage.setItem("isLoggedIn", "true");

      setName(savedUser.name);
      setScreen("dashboard");
    } else {
      alert("Invalid email or password. Please sign up first.");
    }
  }

  function handleLogout() {
    localStorage.removeItem("isLoggedIn");

    setEmail("");
    setPassword("");
    setScreen("auth");
  }

  // INTRO SCREEN

  if (screen === "intro") {
    return (
      <div className="intro-screen">
        <div className="intro-content">
          <div className="logo-icon">🛡️</div>

          <h1>SURAKSHA SETU</h1>

          <p>Your Safety. Our Priority.</p>

          <div className="loader"></div>
        </div>
      </div>
    );
  }

  // LOGIN AND SIGNUP SCREEN

  if (screen === "auth") {
    return (
      <div className="auth-page">

        <div className="auth-left">
          <div className="brand">
            <span>🛡️</span>
            SURAKSHA SETU
          </div>

          <div className="hero-text">
            <h1>
              Your Safety,
              <br />
              Our Responsibility.
            </h1>

            <p>
              A smarter and safer way to connect citizens
              with the support they need.
            </p>
          </div>

          <div className="hero-bottom">
            <p>Stay Alert. Stay Safe. Stay Connected.</p>
          </div>
        </div>

        <div className="auth-right">

          <div className="auth-box">

            <h2>
              {mode === "login"
                ? "Welcome Back"
                : "Create Your Account"}
            </h2>

            <p className="auth-subtitle">
              {mode === "login"
                ? "Sign in to continue to Suraksha Setu."
                : "Join Suraksha Setu and stay connected."}
            </p>

            <div className="auth-tabs">

              <button
                className={mode === "login" ? "active" : ""}
                onClick={() => setMode("login")}
              >
                Login
              </button>

              <button
                className={mode === "signup" ? "active" : ""}
                onClick={() => setMode("signup")}
              >
                Sign Up
              </button>

            </div>

            <form
              onSubmit={
                mode === "login"
                  ? handleLogin
                  : handleSignup
              }
            >

              {mode === "signup" && (
                <>
                  <label>Full Name</label>

                  <input
                    type="text"
                    placeholder="Enter your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />

                  <label>Phone Number</label>

                  <input
                    type="tel"
                    placeholder="Enter your phone number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </>
              )}

              <label>Email Address</label>

              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <label>Password</label>

              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              {mode === "signup" && (
                <>
                  <label>Confirm Password</label>

                  <input
                    type="password"
                    placeholder="Confirm your password"
                    value={confirmPassword}
                    onChange={(e) =>
                      setConfirmPassword(e.target.value)
                    }
                    required
                  />
                </>
              )}

              <button className="submit-btn" type="submit">
                {mode === "login"
                  ? "Login to Your Account →"
                  : "Create Account →"}
              </button>

            </form>

            <p className="auth-footer">
              By continuing, you agree to use Suraksha Setu
              responsibly.
            </p>

          </div>

        </div>
      </div>
    );
  }

  // MAIN DASHBOARD

  if (screen === "dashboard") {
    return (
      <div className="dashboard">

        <nav className="navbar">

          <div className="brand">
            🛡️ SURAKSHA SETU
          </div>

          <div className="nav-right">
            <span>Welcome, {name}</span>

            <button onClick={handleLogout}>
              Logout
            </button>
          </div>

        </nav>

        <div className="dashboard-content">

          <div className="dashboard-heading">
            <p className="small-heading">CITIZEN SAFETY PORTAL</p>

            <h1>
              How can we help you today?
            </h1>

            <p>
              Choose the type of assistance you require.
              We're here to help.
            </p>
          </div>

          <div className="service-cards">

            <div className="service-card emergency">

              <div className="service-icon">🚨</div>

              <span className="service-tag">
                IMMEDIATE ATTENTION
              </span>

              <h2>Emergency</h2>

              <p>
                Facing an urgent situation? Get immediate
                assistance for safety-related emergencies.
              </p>

              <button
                onClick={() => {
                  setSelectedService("Emergency");
                  setScreen("service");
                }}
              >
                Get Emergency Help →
              </button>

            </div>

            <div className="service-card non-emergency">

              <div className="service-icon">📋</div>

              <span className="service-tag">
                GENERAL ASSISTANCE
              </span>

              <h2>Non-Emergency</h2>

              <p>
                Report general concerns, submit complaints
                and access citizen support services.
              </p>

              <button
                onClick={() => {
                  setSelectedService("Non-Emergency");
                  setScreen("service");
                }}
              >
                Continue →
              </button>

            </div>

          </div>

          <div className="safety-note">
            <span>ℹ️</span>

            If you are in immediate danger, contact your
            local emergency services directly.
          </div>

        </div>

      </div>
    );
  }

  // SERVICE SCREEN

  if (screen === "service") {
    return (
      <div className="dashboard">

        <nav className="navbar">
          <div className="brand">🛡️ SURAKSHA SETU</div>

          <button onClick={() => setScreen("dashboard")}>
            ← Back to Dashboard
          </button>
        </nav>

        <div className="service-page">

          <div className="service-icon">🛡️</div>

          <h1>{selectedService}</h1>

          <p>
            You selected {selectedService} assistance.
          </p>

          {selectedService === "Emergency" ? (
            <p>
              If you are in immediate danger, contact
              emergency services. This demo does not
              dispatch emergency assistance.
            </p>
          ) : (
            <p>
              The general complaint and reporting
              facilities will be available here.
            </p>
          )}

          <button onClick={() => setScreen("dashboard")}>
            Return to Dashboard
          </button>

        </div>

      </div>
    );
  }

  return null;
}

export default App;