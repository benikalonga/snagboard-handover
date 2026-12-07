-- Construction snagging and handover. Units, contractors and inspectors are codes; no buyer data.

CREATE TABLE IF NOT EXISTS units (
  code VARCHAR(32) NOT NULL PRIMARY KEY,
  project VARCHAR(32) NOT NULL,
  block VARCHAR(16) NOT NULL,
  rooms JSON NOT NULL,
  handed_over_on DATE NULL,
  KEY idx_unit_project (project)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS snags (
  id CHAR(36) NOT NULL PRIMARY KEY,
  project VARCHAR(32) NOT NULL,
  unit VARCHAR(32) NOT NULL,
  room VARCHAR(24) NOT NULL,
  trade VARCHAR(16) NOT NULL,
  severity ENUM('CRITICAL', 'MAJOR', 'MINOR') NOT NULL,
  description VARCHAR(200) NOT NULL,
  raised_on DATE NOT NULL,
  target DATE NOT NULL,
  status ENUM('OPEN', 'FIXED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  reopened INT UNSIGNED NOT NULL DEFAULT 0,
  raised_by VARCHAR(64) NOT NULL,
  history JSON NOT NULL,
  KEY idx_snag_unit (unit, status),
  KEY idx_snag_trade (project, trade, status),
  CONSTRAINT fk_snag_unit FOREIGN KEY (unit) REFERENCES units (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trade_packages (
  code VARCHAR(32) NOT NULL PRIMARY KEY,
  project VARCHAR(32) NOT NULL,
  trade VARCHAR(16) NOT NULL,
  contractor VARCHAR(32) NOT NULL,
  contract_value BIGINT NOT NULL,
  retention_bps INT NOT NULL,
  UNIQUE KEY uq_pkg_trade (project, trade)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS retention_releases (
  package VARCHAR(32) NOT NULL,
  stage ENUM('PRACTICAL_COMPLETION', 'END_OF_DLP') NOT NULL,
  amount BIGINT NOT NULL,
  released_on DATE NOT NULL,
  released_by VARCHAR(64) NOT NULL,
  PRIMARY KEY (package, stage),
  CONSTRAINT fk_release_pkg FOREIGN KEY (package) REFERENCES trade_packages (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
