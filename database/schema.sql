/* Suraksha Setu database (SQLite). Draft for team review.
   Built by backend/src/init-db.js. Running it again rebuilds the database with dummy data.
   Times are stored in UTC as text. Display them in IST in the app. */

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS PortalLinks;
DROP TABLE IF EXISTS ComplaintStatusHistory;
DROP TABLE IF EXISTS Complaints;
DROP TABLE IF EXISTS ComplaintCategories;
DROP TABLE IF EXISTS ComplaintStatuses;
DROP TABLE IF EXISTS CitizenProfiles;
DROP TABLE IF EXISTS Users;
DROP TABLE IF EXISTS RolePermissions;
DROP TABLE IF EXISTS Permissions;
DROP TABLE IF EXISTS Roles;
DROP TABLE IF EXISTS Departments;

CREATE TABLE Departments (
    DepartmentId   INTEGER PRIMARY KEY,
    DepartmentCode TEXT NOT NULL UNIQUE,            -- POLICE, FIRE, HEALTH (MUNICIPAL later)
    DepartmentName TEXT NOT NULL,
    IsActive       INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0, 1)),
    CreatedAt      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE Roles (
    RoleId   INTEGER PRIMARY KEY,
    RoleCode TEXT NOT NULL UNIQUE,                  -- CITIZEN, STAFF, DEPT_ADMIN, PLATFORM_ADMIN
    RoleName TEXT NOT NULL
);

CREATE TABLE Permissions (
    PermissionCode TEXT PRIMARY KEY,                -- e.g. complaint.view.own
    Description    TEXT NOT NULL
);

CREATE TABLE RolePermissions (
    RoleId         INTEGER NOT NULL REFERENCES Roles(RoleId),
    PermissionCode TEXT NOT NULL REFERENCES Permissions(PermissionCode),
    PRIMARY KEY (RoleId, PermissionCode)
);

CREATE TABLE Users (
    UserId          INTEGER PRIMARY KEY,
    FullName        TEXT NOT NULL,
    Phone           TEXT NOT NULL UNIQUE,
    Email           TEXT,
    PasswordHash    TEXT NOT NULL,                  -- bcrypt, set by the API only
    RoleId          INTEGER NOT NULL REFERENCES Roles(RoleId),
    DepartmentId    INTEGER REFERENCES Departments(DepartmentId),  -- staff and dept admins only
    IsActive        INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0, 1)),
    CreatedByUserId INTEGER REFERENCES Users(UserId),
    CreatedAt       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX UX_Users_Email ON Users(Email) WHERE Email IS NOT NULL;

CREATE TABLE CitizenProfiles (
    UserId            INTEGER PRIMARY KEY REFERENCES Users(UserId),
    AddressLine       TEXT NOT NULL,
    Landmark          TEXT,
    PreferredLanguage TEXT NOT NULL DEFAULT 'en' CHECK (PreferredLanguage IN ('en', 'kn', 'hi')),
    ContactMethod     TEXT NOT NULL DEFAULT 'phone' CHECK (ContactMethod IN ('phone', 'sms', 'email')),
    UpdatedAt         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE ComplaintStatuses (
    StatusCode TEXT PRIMARY KEY,                    -- SUBMITTED, RECEIVED, IN_PROGRESS, RESOLVED, CLOSED
    StatusName TEXT NOT NULL,
    SortOrder  INTEGER NOT NULL UNIQUE
);

CREATE TABLE ComplaintCategories (
    CategoryId   INTEGER PRIMARY KEY,
    CategoryName TEXT NOT NULL,
    DepartmentId INTEGER NOT NULL REFERENCES Departments(DepartmentId),
    IsActive     INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0, 1)),
    UNIQUE (CategoryId, DepartmentId)               -- lets Complaints enforce correct routing
);

CREATE TABLE Complaints (
    ComplaintId       INTEGER PRIMARY KEY,
    ReferenceNumber   TEXT GENERATED ALWAYS AS ('SS-' || substr('000000' || ComplaintId, -6, 6)) STORED UNIQUE,
    CitizenUserId     INTEGER NOT NULL REFERENCES Users(UserId),
    CategoryId        INTEGER NOT NULL,
    DepartmentId      INTEGER NOT NULL REFERENCES Departments(DepartmentId),
    Description       TEXT NOT NULL,
    LocationText      TEXT NOT NULL,
    IncidentAt        TEXT NOT NULL,
    CurrentStatusCode TEXT NOT NULL REFERENCES ComplaintStatuses(StatusCode),
    CreatedAt         TEXT NOT NULL DEFAULT (datetime('now')),
    UpdatedAt         TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (CategoryId, DepartmentId) REFERENCES ComplaintCategories (CategoryId, DepartmentId)
);
CREATE INDEX IX_Complaints_Citizen ON Complaints(CitizenUserId, CreatedAt);
CREATE INDEX IX_Complaints_Department_Status ON Complaints(DepartmentId, CurrentStatusCode, CreatedAt);

CREATE TABLE ComplaintStatusHistory (
    HistoryId       INTEGER PRIMARY KEY,
    ComplaintId     INTEGER NOT NULL REFERENCES Complaints(ComplaintId),
    FromStatusCode  TEXT REFERENCES ComplaintStatuses(StatusCode),   -- NULL for the first entry
    ToStatusCode    TEXT NOT NULL REFERENCES ComplaintStatuses(StatusCode),
    Note            TEXT,
    ChangedByUserId INTEGER NOT NULL REFERENCES Users(UserId),
    ChangedAt       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IX_StatusHistory_Complaint ON ComplaintStatusHistory(ComplaintId, ChangedAt);

-- The audit trail cannot be edited or deleted.
CREATE TRIGGER trg_StatusHistory_NoUpdate
BEFORE UPDATE ON ComplaintStatusHistory
BEGIN
    SELECT RAISE(ABORT, 'Complaint status history is append-only.');
END;

CREATE TRIGGER trg_StatusHistory_NoDelete
BEFORE DELETE ON ComplaintStatusHistory
BEGIN
    SELECT RAISE(ABORT, 'Complaint status history is append-only.');
END;

CREATE TABLE PortalLinks (
    PortalLinkId          INTEGER PRIMARY KEY,
    ComplaintId           INTEGER NOT NULL REFERENCES Complaints(ComplaintId),
    PortalName            TEXT NOT NULL,
    PortalReferenceNumber TEXT,
    SyncStatus            TEXT NOT NULL DEFAULT 'NOT_SENT' CHECK (SyncStatus IN ('NOT_SENT', 'SENT', 'FAILED', 'MOCK')),
    LastSyncedAt          TEXT,
    UNIQUE (ComplaintId, PortalName)
);

/* ===== Seed data (dummy, for testing only) ===== */

INSERT INTO Departments (DepartmentCode, DepartmentName) VALUES
    ('POLICE', 'Police'),
    ('FIRE', 'Fire department'),
    ('HEALTH', 'Health department');

INSERT INTO Roles (RoleCode, RoleName) VALUES
    ('CITIZEN', 'Citizen'),
    ('STAFF', 'Department staff'),
    ('DEPT_ADMIN', 'Department admin'),
    ('PLATFORM_ADMIN', 'Platform admin (pending Open Question 5)');

INSERT INTO Permissions (PermissionCode, Description) VALUES
    ('complaint.create', 'File a complaint'),
    ('complaint.view.own', 'See own complaints across departments'),
    ('complaint.view.department', 'See complaints for own department'),
    ('complaint.update_status', 'Change status of a department complaint'),
    ('user.create_staff', 'Create staff users for own department'),
    ('user.deactivate', 'Deactivate users in own department'),
    ('category.manage', 'Add or change complaint categories'),
    ('institution.manage', 'Onboard institutions and manage platform settings');

-- Platform admin sees no citizen complaints by default (recommendation in Open Question 5).
INSERT INTO RolePermissions (RoleId, PermissionCode) VALUES
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'CITIZEN'), 'complaint.create'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'CITIZEN'), 'complaint.view.own'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'STAFF'), 'complaint.view.department'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'STAFF'), 'complaint.update_status'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'), 'complaint.view.department'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'), 'complaint.update_status'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'), 'user.create_staff'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'), 'user.deactivate'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'), 'category.manage'),
    ((SELECT RoleId FROM Roles WHERE RoleCode = 'PLATFORM_ADMIN'), 'institution.manage');

INSERT INTO ComplaintStatuses (StatusCode, StatusName, SortOrder) VALUES
    ('SUBMITTED', 'Submitted', 1),
    ('RECEIVED', 'Received', 2),
    ('IN_PROGRESS', 'In progress', 3),
    ('RESOLVED', 'Resolved', 4),
    ('CLOSED', 'Closed', 5);

-- PasswordHash is a placeholder. The API replaces it with a bcrypt hash.
INSERT INTO Users (FullName, Phone, PasswordHash, RoleId, DepartmentId) VALUES
    ('Platform Admin (dummy)', '9000000000', 'SET_BY_API',
        (SELECT RoleId FROM Roles WHERE RoleCode = 'PLATFORM_ADMIN'), NULL),
    ('Police Admin (dummy)', '9000000001', 'SET_BY_API',
        (SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'),
        (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE')),
    ('Fire Admin (dummy)', '9000000002', 'SET_BY_API',
        (SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'),
        (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'FIRE')),
    ('Health Admin (dummy)', '9000000003', 'SET_BY_API',
        (SELECT RoleId FROM Roles WHERE RoleCode = 'DEPT_ADMIN'),
        (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'HEALTH')),
    ('Citizen One (dummy)', '9000000100', 'SET_BY_API',
        (SELECT RoleId FROM Roles WHERE RoleCode = 'CITIZEN'), NULL);

INSERT INTO Users (FullName, Phone, PasswordHash, RoleId, DepartmentId, CreatedByUserId) VALUES
    ('Police Staff (dummy)', '9000000011', 'SET_BY_API',
        (SELECT RoleId FROM Roles WHERE RoleCode = 'STAFF'),
        (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE'),
        (SELECT UserId FROM Users WHERE Phone = '9000000001'));

INSERT INTO CitizenProfiles (UserId, AddressLine, Landmark, PreferredLanguage, ContactMethod) VALUES
    ((SELECT UserId FROM Users WHERE Phone = '9000000100'),
     '12 Sample Street, Bengaluru', 'Near the main bus stand', 'kn', 'phone');

-- Mapping is partial. Items to review:
--   Mobile phone theft may need an FIR instead (confirm with mentor).
--   Mosquito breeding and dengue may be municipal (Open Question 2). Seeded under Health for now.
--   Spoiled food: mentor points to Food Safety, which does not exist yet. Not seeded.
INSERT INTO ComplaintCategories (CategoryName, DepartmentId) VALUES
    ('Lost documents (Aadhaar, driving licence, PAN)', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE')),
    ('Mobile phone stolen', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE')),
    ('Noise nuisance', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE')),
    ('Blocked gate or parking', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE')),
    ('Harassment at bus stop', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE')),
    ('Cylinder storage in residential building', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'FIRE')),
    ('Blocked fire exit or expired extinguishers', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'FIRE')),
    ('Illegal firecracker storage', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'FIRE')),
    ('No fire safety equipment', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'FIRE')),
    ('Fire safety check request', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'FIRE')),
    ('Mosquito breeding and dengue', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'HEALTH')),
    ('Doctor often absent at health centre', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'HEALTH')),
    ('Free medicines not given at government hospital', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'HEALTH')),
    ('Hospital charges despite Ayushman Bharat card', (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'HEALTH'));

-- One sample complaint with its full history.
INSERT INTO Complaints (CitizenUserId, CategoryId, DepartmentId, Description, LocationText, IncidentAt, CurrentStatusCode) VALUES
    ((SELECT UserId FROM Users WHERE Phone = '9000000100'),
     (SELECT CategoryId FROM ComplaintCategories WHERE CategoryName = 'Lost documents (Aadhaar, driving licence, PAN)'),
     (SELECT DepartmentId FROM Departments WHERE DepartmentCode = 'POLICE'),
     'Lost my Aadhaar card near the main bus stand on Friday evening.',
     'Near the main bus stand',
     '2026-12-02 18:00:00',
     'RECEIVED');

INSERT INTO ComplaintStatusHistory (ComplaintId, FromStatusCode, ToStatusCode, Note, ChangedByUserId) VALUES
    ((SELECT ComplaintId FROM Complaints WHERE ReferenceNumber = 'SS-000001'), NULL, 'SUBMITTED',
     'Complaint submitted by citizen.', (SELECT UserId FROM Users WHERE Phone = '9000000100')),
    ((SELECT ComplaintId FROM Complaints WHERE ReferenceNumber = 'SS-000001'), 'SUBMITTED', 'RECEIVED',
     'Received at the police desk.', (SELECT UserId FROM Users WHERE Phone = '9000000001'));

-- To look at the data in DB Browser for SQLite, try:
--   SELECT ReferenceNumber, CurrentStatusCode FROM Complaints;
--   SELECT * FROM ComplaintStatusHistory;