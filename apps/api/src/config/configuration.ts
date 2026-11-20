export default () => ({
  port: Number(process.env.API_PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ?? 'file:../../data/job_management.db',
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? '',
  },
})
