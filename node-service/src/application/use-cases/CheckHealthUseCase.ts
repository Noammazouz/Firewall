import { HealthCheckPort, HealthStatus } from '../ports/in/HealthCheckPort';

export class CheckHealthUseCase implements HealthCheckPort {
  execute(): HealthStatus {
    return { status: 'ok' };
  }
}
