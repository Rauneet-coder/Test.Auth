import app from "./src/app.js";
import connectDB from "./src/config/database.js";
import config from "./src/config/config.js";
import { startIncidentAnalysisWorker } from "./src/services/incidentAnalysis.worker.js";

await connectDB();

app.listen(config.PORT, () => {
  console.log(`Server is running on port ${config.PORT}`);
  startIncidentAnalysisWorker();
});
