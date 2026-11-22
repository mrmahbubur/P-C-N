import { runAutomatedTestSuite } from './test-suite';

async function main() {
  console.log('================================================================');
  console.log('M R S — AUTONOMOUS TEST RUNNER & VERIFICATION ENGINE');
  console.log('================================================================\n');

  const summary = await runAutomatedTestSuite();

  console.log(`Execution Time: ${summary.durationMs}ms`);
  console.log(`Total Tests Run: ${summary.totalTests}`);
  console.log(`Passed: ${summary.passedCount} | Failed: ${summary.failedCount}\n`);

  console.log('Module Breakdown:');
  for (const test of summary.results) {
    const symbol = test.passed ? '✓' : '✗';
    console.log(` [${symbol}] [${test.module}] ${test.testName} (${test.durationMs}ms)`);
    if (!test.passed && test.error) {
      console.error(`     Error: ${test.error}`);
    }
  }

  console.log('\n================================================================');
  if (summary.allPassed) {
    console.log('STATUS: ALL TESTS PASSED SUCCESSFULLY (READY FOR DEPLOYMENT)');
    process.exit(0);
  } else {
    console.error('STATUS: TEST REGRESSIONS DETECTED');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal Test Runner Exception:', err);
  process.exit(1);
});
