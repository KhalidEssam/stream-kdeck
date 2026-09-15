const pattern = /[^>]>[^>]/;

const testCases = [
  'echo hello > file.txt',
  'echo "test > file"',
  'git status > out.txt',
  'cat file >> output.log',
  'echo test>>>file.txt',
  'grep -r pattern > /dev/null',
];

testCases.forEach(cmd => {
  console.log(`"${cmd}" matches: ${pattern.test(cmd)}`);
});
