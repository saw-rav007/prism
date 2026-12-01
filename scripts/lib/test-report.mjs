export function facetCountPropertyTests(report, themes) {
  const cases = new Map();
  for (const file of report.testResults) {
    for (const test of file.assertionResults) {
      if (test.status !== 'passed' || !test.ancestorTitles.includes('query engine vs naive filter (A5 property test)')) continue;
      const match = /^([a-z-]+): ([1-9]\d*) random queries match exactly$/.exec(test.title);
      if (match && themes.includes(match[1])) cases.set(match[1], Number(match[2]));
    }
  }
  if (cases.size !== themes.length) throw new Error('Vitest did not report passing A5 property cases for every brand');
  return [...cases.values()].reduce((total, count) => total + count, 0);
}
