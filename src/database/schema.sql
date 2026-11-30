CREATE TABLE IF NOT EXISTS visitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    name TEXT NOT NULL CHECK(length(name) <= 50),
    name_kana TEXT CHECK(length(name_kana) <= 100),
    phone TEXT CHECK(length(phone) <= 20),
    email TEXT CHECK(length(email) <= 254),

    scheduled_date TEXT NOT NULL,
    actual_visit_date TEXT,

    staff_name TEXT NOT NULL CHECK(length(staff_name) <= 50),

    visit_status TEXT NOT NULL,
    followup_status TEXT NOT NULL,
    next_followup_date TEXT,

    remarks TEXT CHECK(length(remarks) <= 500),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS surveys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    visitor_id INTEGER NOT NULL UNIQUE,

    response_date TEXT NOT NULL,
    satisfaction TEXT,
    usage_intention TEXT NOT NULL,

    desired_support TEXT CHECK(length(desired_support) <= 500),
    comments TEXT CHECK(length(comments) <= 1000),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (visitor_id)
        REFERENCES visitors(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS followup_histories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    visitor_id INTEGER NOT NULL,

    contact_date TEXT NOT NULL,
    contact_method TEXT NOT NULL,

    staff_name TEXT NOT NULL CHECK(length(staff_name) <= 50),
    content TEXT NOT NULL CHECK(length(content) <= 1000),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (visitor_id)
        REFERENCES visitors(id)
        ON DELETE CASCADE
);