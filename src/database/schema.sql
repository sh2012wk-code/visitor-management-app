-- 見学者情報
CREATE TABLE IF NOT EXISTS visitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 50),
    name_kana TEXT CHECK(length(name_kana) <= 100),
    gender TEXT CHECK(length(gender) <= 30),
    birth_date TEXT,
    address TEXT CHECK(length(address) <= 300),
    phone TEXT CHECK(length(phone) <= 20),
    email TEXT CHECK(length(email) <= 254),
    disability_name TEXT CHECK(length(disability_name) <= 200),
    medication TEXT CHECK(medication IN ('有り', '無し')),
    seizure TEXT CHECK(seizure IN ('有り', '無し')),
    disability_history TEXT CHECK(length(disability_history) <= 500),
    actual_visit_date TEXT NOT NULL,
    staff_name TEXT NOT NULL CHECK(length(staff_name) BETWEEN 1 AND 50),
    next_followup_date TEXT,
    remarks TEXT CHECK(length(remarks) <= 500),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- 服薬または発作が有りの場合は詳細情報を必須とする
    CHECK (
        (
            COALESCE(medication, '') <> '有り'
            AND COALESCE(seizure, '') <> '有り'
        )
        OR length(trim(COALESCE(disability_history, ''),
                       char(9, 10, 11, 12, 13, 32, 12288))) > 0
    )
);

-- アンケート情報
CREATE TABLE IF NOT EXISTS surveys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id INTEGER NOT NULL UNIQUE,
    response_date TEXT NOT NULL,
    desired_income TEXT CHECK(length(desired_income) <= 100),
    desired_occupation TEXT CHECK(length(desired_occupation) <= 200),
    desired_work_location TEXT CHECK(length(desired_work_location) <= 200),
    current_concerns TEXT CHECK(length(current_concerns) <= 500),
    referral_source TEXT CHECK(length(referral_source) <= 200),
    comments TEXT CHECK(length(comments) <= 1000),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (visitor_id)
        REFERENCES visitors(id)
        ON DELETE CASCADE
);

-- 追客履歴
CREATE TABLE IF NOT EXISTS followup_histories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id INTEGER NOT NULL,
    contact_date TEXT,
    contact_method TEXT CHECK(
        contact_method IN ('電話', 'メール', '対面', 'その他')
    ),
    staff_name TEXT CHECK(length(staff_name) <= 50),
    content TEXT CHECK(length(content) <= 1000),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (visitor_id)
        REFERENCES visitors(id)
        ON DELETE CASCADE,

    -- 少なくとも1項目の入力を必須とする
    CHECK (
        length(trim(COALESCE(contact_date, ''),
                    char(9, 10, 11, 12, 13, 32, 12288))) > 0
        OR contact_method IS NOT NULL
        OR length(trim(COALESCE(staff_name, ''),
                       char(9, 10, 11, 12, 13, 32, 12288))) > 0
        OR length(trim(COALESCE(content, ''),
                       char(9, 10, 11, 12, 13, 32, 12288))) > 0
    )
);

-- 見学者の手帳情報
CREATE TABLE IF NOT EXISTS visitor_certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id INTEGER NOT NULL,
    certificate_type TEXT NOT NULL CHECK(
        certificate_type IN (
            '身体障害者手帳',
            '療育手帳',
            '精神障害者保健福祉手帳'
        )
    ),
    certificate_grade TEXT CHECK(length(certificate_grade) <= 20),
    certificate_acquired_month TEXT,

    FOREIGN KEY (visitor_id)
        REFERENCES visitors(id)
        ON DELETE CASCADE,

    UNIQUE (visitor_id, certificate_type)
);

-- 希望雇用形態
CREATE TABLE IF NOT EXISTS survey_employment_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_id INTEGER NOT NULL,
    employment_type TEXT NOT NULL CHECK(
        employment_type IN (
            '正社員',
            '契約社員',
            '派遣社員',
            'パート/アルバイト'
        )
    ),

-- 親テーブル(surveys)削除時に自動的に削除する
    FOREIGN KEY (survey_id)
        REFERENCES surveys(id)
        ON DELETE CASCADE,

    UNIQUE (survey_id, employment_type)
);