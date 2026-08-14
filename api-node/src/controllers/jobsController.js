import * as jobQueue from "../services/jobQueue.js";

export async function listJobs(req, res, next) {
  try {
    const { documentId } = req.query;
    const jobs = await jobQueue.listJobs({ documentId });
    res.json({ jobs });
  } catch (err) {
    next(err);
  }
}

export async function getJob(req, res, next) {
  try {
    const job = await jobQueue.getJobById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: "job not found" });
    }
    res.json({ job });
  } catch (err) {
    next(err);
  }
}
