import { app } from './app.js';
import logger from './utils/logger.js';

const PORT = process.env.PORT || 8003;

app.listen(PORT, () => {
  logger.info(`Workflow Service running on port ${PORT}`);
});
