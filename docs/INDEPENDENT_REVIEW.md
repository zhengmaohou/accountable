# Independent Review

## Summary

One Important finding needs fixing before merge.

## Response, December 24, 2026

**The finding below was checked and rejected. Don't make the change it suggests.** Each claim was tested with the installed library, `@supabase/auth-js` 2.121.0:

- **The request does end the session.** `auth.admin.signOut` sends the person's own token with the publishable key, and needs no secret key. The supported `auth.signOut` calls the same method and sends an identical request. The live Supabase project answered one with a 204.
- **No token is left behind.** The client keeps no session in memory. It reads the saved one from storage each time, so once that's removed `accessToken()` gives `null`.
- **The tests do cover it.** `signIn.test.ts` runs the real library with only the network faked, and checks that the token is gone.
- **The suggested fix breaks U4.** With a token that had run out and no connection, `auth.signOut({ scope: "local" })` kept the saved sign-in for 25 seconds. Two of the sign-out tests fail with it.

## Important

1. **Production sign-out calls an admin-only Supabase API.** [frontend/src/lib/signIn.ts:117](/C:/MyWorks/AISDLCTutorial/projects/accountable/frontend/src/lib/signIn.ts:117) calls `auth.admin.signOut` from a browser client built with the publishable key. Supabase documents that methods under `auth.admin` require a secret key; that key cannot be shipped to the browser. The request therefore cannot revoke the session, and the code has already removed the local-storage entry without clearing the Supabase client's in-memory session. `accessToken()` can continue returning the old token in this tab after sign-out, so API requests that run afterward can still be authorized as that user. The sign-out tests stub a successful `/auth/v1/logout?scope=local` response and don't verify the production client method or its local session state. Use the browser client's supported local `auth.signOut({ scope: "local" })` path and cover the client state after it completes.
