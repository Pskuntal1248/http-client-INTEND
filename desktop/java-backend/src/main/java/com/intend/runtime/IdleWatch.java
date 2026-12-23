package com.intend.runtime;

import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Idle means no received bytes, separate from the overall session deadline. */
final class IdleWatch implements AutoCloseable {

  final AtomicLong last = new AtomicLong(System.nanoTime());
  final AtomicBoolean timedOut = new AtomicBoolean();
  final ScheduledFuture<?> task;

  IdleWatch(ScheduledExecutorService timer, long milliseconds, Runnable close) {
    long interval = Math.max(10, Math.min(1000, milliseconds / 4));
    task = timer.scheduleAtFixedRate(
      () -> {
        if (
          System.nanoTime() - last.get() >= TimeUnit.MILLISECONDS.toNanos(milliseconds) &&
          timedOut.compareAndSet(false, true)
        ) close.run();
      },
      interval,
      interval,
      TimeUnit.MILLISECONDS
    );
  }

  void progress() {
    last.set(System.nanoTime());
  }

  public void close() {
    task.cancel(false);
  }
}
