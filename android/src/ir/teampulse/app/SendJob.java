package ir.teampulse.app;

import android.app.job.JobParameters;
import android.app.job.JobService;

public final class SendJob extends JobService {
  @Override public boolean onStartJob(final JobParameters params) {
    new Thread(new Runnable() { @Override public void run() { jobFinished(params, !Sender.flush(SendJob.this, 240000)); } }).start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters params) { return true; }
}
