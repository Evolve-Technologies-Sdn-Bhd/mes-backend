import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // POST /auth/login  { identifier, password } -> { token, user }
  // `identifier` may be a username or an email. `username` is still accepted
  // for backward compatibility.
  @Post('login')
  login(@Body() body: { identifier?: string; username?: string; password?: string }) {
    return this.auth.login(body?.identifier ?? body?.username ?? '', body?.password ?? '');
  }

  // GET /auth/me  (Bearer token) -> current user from the token
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: { user: unknown }) {
    return req.user;
  }
}
