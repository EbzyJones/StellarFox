/**
 * Generate code examples for API endpoints in multiple languages
 */

import { RouteMetadata } from './docScanner';

export interface CodeExample {
  language: string;
  label: string;
  code: string;
}

/**
 * Generate cURL example
 */
export function generateCurlExample(route: RouteMetadata): CodeExample {
  const baseUrl = 'https://api.bankerchanger.com';
  const url = `${baseUrl}${route.path}`;
  const authHeader = route.security?.includes('bearerAuth')
    ? ' \\\n  -H "Authorization: Bearer YOUR_TOKEN"'
    : '';

  let code = `curl -X ${route.method} "${url}"`;

  if (authHeader) {
    code += authHeader;
  }

  code += ' \\\n  -H "Content-Type: application/json"';

  if (route.requestBody?.example) {
    code += ` \\\n  -d '${JSON.stringify(route.requestBody.example, null, 2)}'`;
  }

  return {
    language: 'bash',
    label: 'cURL',
    code,
  };
}

/**
 * Generate JavaScript/TypeScript example
 */
export function generateJavaScriptExample(route: RouteMetadata): CodeExample {
  const url = `https://api.bankerchanger.com${route.path}`;
  const needsAuth = route.security?.includes('bearerAuth');

  let code = `// JavaScript / TypeScript\n`;
  code += `const response = await fetch("${url}", {\n`;
  code += `  method: "${route.method}",\n`;
  code += `  headers: {\n`;
  code += `    "Content-Type": "application/json",\n`;
  if (needsAuth) {
    code += `    "Authorization": "Bearer YOUR_TOKEN",\n`;
  }
  code += `  },\n`;

  if (route.requestBody?.example) {
    code += `  body: JSON.stringify(${JSON.stringify(route.requestBody.example, null, 4)}),\n`;
  }

  code += `});\n`;
  code += `\nconst data = await response.json();\n`;
  code += `console.log(data);`;

  return {
    language: 'javascript',
    label: 'JavaScript',
    code,
  };
}

/**
 * Generate Python example
 */
export function generatePythonExample(route: RouteMetadata): CodeExample {
  const url = `https://api.bankerchanger.com${route.path}`;
  const needsAuth = route.security?.includes('bearerAuth');

  let code = `import requests\n\n`;
  code += `url = "${url}"\n`;

  if (needsAuth) {
    code += `headers = {\n`;
    code += `    "Authorization": "Bearer YOUR_TOKEN",\n`;
    code += `    "Content-Type": "application/json",\n`;
    code += `}\n`;
  } else {
    code += `headers = {"Content-Type": "application/json"}\n`;
  }

  if (route.requestBody?.example) {
    code += `\npayload = ${JSON.stringify(route.requestBody.example, null, 4)}\n`;
  }

  code += `\nresponse = requests.${route.method.toLowerCase()}(url`;

  if (needsAuth || route.requestBody?.example) {
    code += `, headers=headers`;
    if (route.requestBody?.example) {
      code += `, json=payload`;
    }
  }

  code += `)\n`;
  code += `data = response.json()\n`;
  code += `print(data)`;

  return {
    language: 'python',
    label: 'Python',
    code,
  };
}

/**
 * Generate Go example
 */
export function generateGoExample(route: RouteMetadata): CodeExample {
  const url = `https://api.bankerchanger.com${route.path}`;
  const needsAuth = route.security?.includes('bearerAuth');

  let code = `package main\n\n`;
  code += `import (\n`;
  code += `  "fmt"\n`;
  code += `  "net/http"\n`;
  code += `  "io/ioutil"\n`;
  if (route.requestBody?.example) {
    code += `  "bytes"\n`;
    code += `  "encoding/json"\n`;
  }
  code += `)\n\n`;

  code += `func main() {\n`;

  if (route.requestBody?.example) {
    code += `  payload := map[string]interface{}{\n`;
    for (const [key, value] of Object.entries(route.requestBody.example)) {
      code += `    "${key}": ${JSON.stringify(value)},\n`;
    }
    code += `  }\n`;
    code += `  jsonData, _ := json.Marshal(payload)\n`;
    code += `  req, _ := http.NewRequest("${route.method}", "${url}", bytes.NewBuffer(jsonData))\n`;
  } else {
    code += `  req, _ := http.NewRequest("${route.method}", "${url}", nil)\n`;
  }

  if (needsAuth) {
    code += `  req.Header.Set("Authorization", "Bearer YOUR_TOKEN")\n`;
  }
  code += `  req.Header.Set("Content-Type", "application/json")\n`;

  code += `\n  client := &http.Client{}\n`;
  code += `  resp, _ := client.Do(req)\n`;
  code += `  defer resp.Body.Close()\n`;
  code += `\n  body, _ := ioutil.ReadAll(resp.Body)\n`;
  code += `  fmt.Println(string(body))\n`;
  code += `}`;

  return {
    language: 'go',
    label: 'Go',
    code,
  };
}

/**
 * Generate PHP example
 */
export function generatePHPExample(route: RouteMetadata): CodeExample {
  const url = `https://api.bankerchanger.com${route.path}`;
  const needsAuth = route.security?.includes('bearerAuth');

  let code = `<?php\n\n`;
  code += `$url = "${url}";\n`;
  code += `$method = "${route.method}";\n`;

  if (needsAuth) {
    code += `$headers = [\n`;
    code += `  "Authorization: Bearer YOUR_TOKEN",\n`;
    code += `  "Content-Type: application/json",\n`;
    code += `];\n`;
  }

  if (route.requestBody?.example) {
    code += `\n$payload = ${JSON.stringify(route.requestBody.example, null, 2)};\n`;
    code += `$data = json_encode($payload);\n`;
  }

  code += `\n$ch = curl_init();\n`;
  code += `curl_setopt($ch, CURLOPT_URL, $url);\n`;
  code += `curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);\n`;

  if (needsAuth) {
    code += `curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);\n`;
  }

  if (route.requestBody?.example) {
    code += `curl_setopt($ch, CURLOPT_POSTFIELDS, $data);\n`;
  }

  code += `curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\n`;
  code += `\n$response = curl_exec($ch);\n`;
  code += `$data = json_decode($response, true);\n`;
  code += `print_r($data);\n`;
  code += `?>`;

  return {
    language: 'php',
    label: 'PHP',
    code,
  };
}

/**
 * Generate C# example
 */
export function generateCSharpExample(route: RouteMetadata): CodeExample {
  const url = `https://api.bankerchanger.com${route.path}`;
  const needsAuth = route.security?.includes('bearerAuth');

  let code = `using System;\n`;
  code += `using System.Net.Http;\n`;
  code += `using System.Threading.Tasks;\n`;
  code += `using Newtonsoft.Json;\n\n`;

  code += `class Program\n{\n`;
  code += `  static async Task Main()\n  {\n`;
  code += `    using (var client = new HttpClient())\n    {\n`;

  if (needsAuth) {
    code += `      client.DefaultRequestHeaders.Add("Authorization", "Bearer YOUR_TOKEN");\n`;
  }

  code += `      var url = "${url}";\n`;

  if (route.requestBody?.example) {
    code += `      var payload = new\n      {\n`;
    for (const [key, value] of Object.entries(route.requestBody.example)) {
      code += `        ${key} = ${JSON.stringify(value)},\n`;
    }
    code += `      };\n`;
    code += `      var content = new StringContent(JsonConvert.SerializeObject(payload), System.Text.Encoding.UTF8, "application/json");\n`;
    code += `\n      var response = await client.${route.method === 'GET' ? 'GetAsync' : 'PostAsync'}(url, content);\n`;
  } else {
    code += `      var response = await client.${route.method === 'GET' ? 'GetAsync' : 'PostAsync'}(url, null);\n`;
  }

  code += `      var result = await response.Content.ReadAsStringAsync();\n`;
  code += `      Console.WriteLine(result);\n`;
  code += `    }\n  }\n}`;

  return {
    language: 'csharp',
    label: 'C#',
    code,
  };
}

/**
 * Generate all code examples for a route
 */
export function generateAllExamples(route: RouteMetadata): CodeExample[] {
  return [
    generateCurlExample(route),
    generateJavaScriptExample(route),
    generatePythonExample(route),
    generateGoExample(route),
    generatePHPExample(route),
    generateCSharpExample(route),
  ];
}

/**
 * Generate a code example in a specific language
 */
export function generateExample(
  route: RouteMetadata,
  language: string,
): CodeExample | null {
  const languageLower = language.toLowerCase();

  switch (languageLower) {
    case 'curl':
    case 'bash':
      return generateCurlExample(route);
    case 'javascript':
    case 'typescript':
    case 'js':
    case 'ts':
      return generateJavaScriptExample(route);
    case 'python':
    case 'py':
      return generatePythonExample(route);
    case 'go':
    case 'golang':
      return generateGoExample(route);
    case 'php':
      return generatePHPExample(route);
    case 'csharp':
    case 'c#':
    case 'cs':
      return generateCSharpExample(route);
    default:
      return null;
  }
}
