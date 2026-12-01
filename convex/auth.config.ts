/**
 * Kinde as a custom JWT provider. The web app forwards Kinde's *ID token* (aud = client id), so
 * `applicationID` is KINDE_CLIENT_ID. Set on the Convex deployment:
 *   npx convex env set KINDE_ISSUER_URL https://<subdomain>.kinde.com
 *   npx convex env set KINDE_CLIENT_ID <client id>
 * Before the Kinde app exists, set both to `unconfigured` (Convex insists every variable named
 * here is set): no provider is registered and functions act as DEV_USER_ID (lib/auth.ts).
 */
const issuer = process.env.KINDE_ISSUER_URL;
const clientId = process.env.KINDE_CLIENT_ID;
const UNCONFIGURED = 'unconfigured';
const configured = !!issuer && !!clientId && issuer !== UNCONFIGURED && clientId !== UNCONFIGURED;

export default {
	providers: configured
		? [
				{
					type: 'customJwt',
					issuer,
					jwks: `${issuer}/.well-known/jwks`,
					algorithm: 'RS256',
					applicationID: clientId
				}
			]
		: []
};
