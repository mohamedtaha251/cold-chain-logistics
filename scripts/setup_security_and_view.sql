-- ====================================================================
-- FDE ENTERPRISE SECURITY & SEMANTIC LAYER SCRIPT (SQL Server / T-SQL)
-- Purpose: Protect the legacy DB from LLM hallucinations and mutations
-- Note: Uses GO batch separators (run in SSMS, VS Code MSSQL, or sqlcmd)
-- ====================================================================

USE [master];
GO

-- 1. Create a dedicated schema for clean AI views (idempotent, owned by dbo for ownership chaining)
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'FDE_VIEWS')
BEGIN
    EXEC(N'CREATE SCHEMA [FDE_VIEWS] AUTHORIZATION [dbo];');
END
GO

-- 2. Create or update the Semantic View (translating legacy names to clean English)
CREATE OR ALTER VIEW [FDE_VIEWS].[VW_ACTIVE_FLEET] AS
SELECT
    [TS_UTC] AS [Timestamp],
    [V_LAT] AS [Latitude],
    [V_LON] AS [Longitude],
    CAST([IOT_TEMP_VAL_C] AS FLOAT) AS [Current_Temperature_C],
    [CGO_COND_CD] AS [Cargo_Condition_Code],
    [RISK_CLS_TXT] AS [Risk_Classification],
    [DELAY_PROB_DEC] AS [Delay_Probability],
    [PRT_CNG_LVL] AS [Port_Congestion_Level],
    [RT_RSK_IDX] AS [Route_Risk_Index]
FROM [dbo].[TBL_SC_FLEET_HIST_RAW];
GO

-- 3. Create a strict Read-Only Login and User for the AI Agent (idempotent)
-- Replace '<YOUR_STRONG_PASSWORD>' with SQL_AGENT_PASSWORD from your .env before running.
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'USR_FDE_RO')
BEGIN
    CREATE LOGIN [USR_FDE_RO] WITH PASSWORD = N'<YOUR_STRONG_PASSWORD>', CHECK_POLICY = ON;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'USR_FDE_RO')
BEGIN
    CREATE USER [USR_FDE_RO] FOR LOGIN [USR_FDE_RO];
END
GO

-- 4. Grant SELECT ONLY on the semantic view; explicitly deny raw table and writes to dbo
GRANT SELECT ON [FDE_VIEWS].[VW_ACTIVE_FLEET] TO [USR_FDE_RO];
DENY SELECT ON [dbo].[TBL_SC_FLEET_HIST_RAW] TO [USR_FDE_RO];
DENY INSERT, UPDATE, DELETE, ALTER ON SCHEMA::[dbo] TO [USR_FDE_RO];
GO
