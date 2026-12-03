# Railway portfolio demo

The root Dockerfile packages the Vite UI and Express API in one non-root container. The hosted app uses sample slots only and has a browser-only owner demo while keeping the real owner dashboard and owner API disabled. It does not collect customer names or contact details. Keep real appointments and owner administration out of this deployment.

## Before the first deploy

1. On the existing private PostgreSQL service, create a database named `barbershop_booking` and a dedicated login that can migrate and query only this app's tables. Use an administrator only for provisioning. Do not give the app administrator credentials, open a public database proxy, or change permissions on any existing app or database. The container refuses to run migrations on any other database.
2. Add **one** Railway service for this repo, using the root Dockerfile, and set its private `DATABASE_URL` using the dedicated login. Do not copy the existing apps' database URLs or set an owner key. No credentials should go into source control.
3. Before deploying, enable **Serverless** in service settings, set the deployment health check to `/health`, and use one replica. Don't enable PR environments, uptime polling, or a scheduler. Railway injects `PORT`. The process closes idle database connections after five seconds, and the health endpoint does not query the database.
4. Open the public domain and verify a booking, cancellation and refreshed availability. Try the sample owner dashboard and confirm changes never affect customer slots. Confirm the real owner page and API still return 404. Close the page, then check Railway's service map after an undisturbed idle period. Verify it shows **Sleeping**, then request the page again to verify wake-up. A first request may need a retry.
5. Check workspace usage after the trial deploy. The existing PostgreSQL service may stay online and volume usage still counts. This setup removes the need for another database service, not for database storage. Do not change workspace limits since those apply to the other apps too.

Railway's [Serverless guide](https://docs.railway.com/deployments/serverless) explains sleep behavior. The default local build and owner preview are unchanged.
