import { CheckHealthUseCase } from './application/use-cases/CheckHealthUseCase';
import { createServer } from './adapters/in/http/server';

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

const healthCheck = new CheckHealthUseCase();
const app = createServer(healthCheck);

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
