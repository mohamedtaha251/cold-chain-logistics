-- ====================================================================
-- FDE ENTERPRISE AUDIT LOGGING SCRIPT (SQL Server / T-SQL)
-- Purpose: Store agent execution traces inside client-owned MSSQL DB
-- Note: Run as admin (sa / SQL_ADMIN_USER), NOT as USR_FDE_RO
-- ====================================================================

USE [master];
GO

-- 1. Create the AgentAuditLog physical TABLE inside the FDE_VIEWS schema (idempotent)
IF OBJECT_ID(N'[FDE_VIEWS].[AgentAuditLog]', N'U') IS NULL
BEGIN
    CREATE TABLE [FDE_VIEWS].[AgentAuditLog] (
        [LogID] INT IDENTITY(1,1) PRIMARY KEY,
        [Timestamp] DATETIME NOT NULL DEFAULT GETDATE(),
        [SessionID] VARCHAR(50) NOT NULL,
        [NodeExecuted] VARCHAR(50) NOT NULL,
        [ToolName] VARCHAR(100) NULL,
        [Content] NVARCHAR(MAX) NULL -- NVARCHAR handles JSON & large LLM outputs safely
    );
END
GO

-- 2. Append-only least-privilege security for the AI Agent user
--    Agent can INSERT audit traces, but cannot read, modify, or delete them.
GRANT INSERT ON [FDE_VIEWS].[AgentAuditLog] TO [USR_FDE_RO];
DENY SELECT, UPDATE, DELETE ON [FDE_VIEWS].[AgentAuditLog] TO [USR_FDE_RO];
GO
