-- ====================================================================
-- FDE ENTERPRISE AUTHENTICATION TABLES (SQL Server / T-SQL)
-- Purpose: Store user accounts for DeerFlow-style cookie+JWT auth
-- Note: Run as admin (sa / SQL_ADMIN_USER), NOT as USR_FDE_RO
-- ====================================================================

USE [master];
GO

IF OBJECT_ID(N'[FDE_VIEWS].[Users]', N'U') IS NULL
BEGIN
    CREATE TABLE [FDE_VIEWS].[Users] (
        [id] VARCHAR(36) PRIMARY KEY,
        [email] NVARCHAR(255) NOT NULL UNIQUE,
        [password_hash] NVARCHAR(255) NOT NULL,
        [system_role] VARCHAR(20) NOT NULL DEFAULT 'user', -- 'admin' or 'user'
        [token_version] INT NOT NULL DEFAULT 0,
        [needs_setup] BIT NOT NULL DEFAULT 0,
        [disabled] BIT NOT NULL DEFAULT 0,
        [created_at] DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- Ensure read-only agent user cannot access user credentials directly.
-- Configure SQL_AUTH_USER / SQL_AUTH_PASSWORD (or SQL_ADMIN_USER) for auth queries.
DENY SELECT, INSERT, UPDATE, DELETE ON [FDE_VIEWS].[Users] TO [USR_FDE_RO];
GO
