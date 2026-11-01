// P1 owns content indexing. Do not enqueue work with no active handler.
process.stderr.write(
  'search.rebuild is registered for P1; no content indexing handler is active in P0.\n',
);
process.exitCode = 2;
