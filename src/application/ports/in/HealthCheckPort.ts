export interface HealthStatus {
  status: 'ok';
}

export interface HealthCheckPort {
  execute(): HealthStatus;
}
