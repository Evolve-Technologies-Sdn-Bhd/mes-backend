// Central JWT secret so signing (AuthModule) and verifying (JwtStrategy) always
// use the same value, regardless of when process.env is populated.
// Override via JWT_SECRET in the backend .env for anything beyond local dev.
export const jwtConstants = {
  secret: process.env.JWT_SECRET || 'dev-mes-secret-change-me-in-prod',
  expiresIn: '7d',
};
