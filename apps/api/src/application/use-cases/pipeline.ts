import {
  enqueueDiscoverTrends,
  enqueueGenerateContent,
  enqueueGenerateMedia,
  enqueuePublishContent,
  enqueueRunPipeline,
  type PipelineJobData,
  type Queue,
} from '@prepromo/queue';

export class TriggerPipelineUseCase {
  constructor(private readonly queue: Queue<PipelineJobData>) {}

  async discoverTrends(triggeredBy?: string) {
    const jobId = await enqueueDiscoverTrends(this.queue, triggeredBy);
    return { jobId, jobName: 'discover-trends' };
  }

  async generateContent(triggeredBy?: string) {
    const jobId = await enqueueGenerateContent(this.queue, triggeredBy);
    return { jobId, jobName: 'generate-content' };
  }

  async generateMedia(triggeredBy?: string, draftId?: string) {
    const jobId = await enqueueGenerateMedia(this.queue, triggeredBy, draftId);
    return { jobId, jobName: 'generate-media' };
  }

  async publishContent(triggeredBy?: string, draftId?: string) {
    const jobId = await enqueuePublishContent(this.queue, triggeredBy, draftId);
    return { jobId, jobName: 'publish-content' };
  }

  async runFull(triggeredBy?: string) {
    const jobId = await enqueueRunPipeline(this.queue, triggeredBy);
    return { jobId, jobName: 'run-pipeline' };
  }
}
