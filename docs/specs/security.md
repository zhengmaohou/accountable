# Security

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

There's no sign-in, so the app relies on being reachable only from this computer:

- The backend and Vite listen on the local machine only.
- Vite refuses any address whose path has a backslash or two slashes in a row, encoded or not. On Windows such a path can name another computer, and Vite would connect to it just to look for the file, so any web page could have set that off. The part after the `?` isn't checked, so a search for a web address still works.
- No cross-origin access is allowed, and the backend's trusted host check accepts only `localhost` and `127.0.0.1`. This stops other websites in the same browser from reading or changing customer data.
- The same goes for Vite, because it's the address the browser uses and it sits in front of the backend. Its CORS support is off, since by default it trusts pages on other local ports, and it serves only `frontend/` and the packages, since by default it serves the whole repo, database included.
- The API accepts only JSON request bodies.
- Website links must be `http` or `https`, so a saved value can't run a script when clicked.
- The database file stays out of git, which `.gitignore` already handles.
