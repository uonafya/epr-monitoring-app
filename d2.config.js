const config = {
    type: 'app',
    title: 'EPR Monitoring App',
    name: 'epr-monitoring-app',
    minDHIS2Version: '2.38',

    entryPoints: {
        app: './src/App.tsx',
    },

    // Registers EPR_MONITORING_ADMIN as a custom authority with DHIS2 at
    // (re)install time so it appears in the user-role admin UI for assignment.
    // UI-only — provides no API-level write protection on its own.
    customAuthorities: ['EPR_MONITORING_ADMIN'],

    additionalNamespaces: [
        {
            namespace: 'epr-monitoring',
            writeAuthorities: ['EPR_MONITORING_ADMIN'],
            // readAuthorities intentionally OMITTED.
            // Read access to epr-monitoring/appConfig MUST remain open to all
            // authenticated users. The Dashboard reads appConfig for every user
            // to determine which indicators/periods to display — gating read
            // behind EPR_MONITORING_ADMIN would break the dashboard for non-admins.
            // "If only writeAuthorities are defined, read is not restricted."
            // WARNING: Do NOT add readAuthorities: [] — empty array behavior at the
            // DHIS2 server level is undocumented and may silently deny all reads.
        },
    ],
}

module.exports = config
