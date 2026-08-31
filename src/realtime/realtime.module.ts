import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule } from '../modules/auth/auth.module';
import { RealtimeGateway } from './realtime.gateway';

@Global()
@Module({
  // AuthModule supplies TokenService (for assertUsable); JwtModule is
  // registered here because secrets are passed per verify call.
  imports: [AuthModule, JwtModule.register({})],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
