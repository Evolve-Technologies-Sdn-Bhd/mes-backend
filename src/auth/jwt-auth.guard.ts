import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

// Protect any route with @UseGuards(JwtAuthGuard); requires a valid Bearer token.
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
