import * as https from 'https';
import { createPlatformError } from '../policies/PlatformError';
import { LLMReasoningHandler } from './LLMReasoningHandler';

export class OpenAIReasoningHandler implements LLMReasoningHandler {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(model = 'gpt-4o-mini', apiKey?: string, baseUrl?: string) {
    this.apiKey = apiKey || process.env.OPENAI_API_KEY || '';
    this.model = process.env.QE_LLM_MODEL || model;
    this.baseUrl = baseUrl || process.env.OPENAI_BASE_URL || 'api.openai.com';
  }

  public async generateStructuredOutput<T>(
    instructions: string,
    input: unknown,
    tools?: unknown[]
  ): Promise<T> {
    if (!this.apiKey) {
      throw createPlatformError(
        'LLM_API_KEY_MISSING',
        'CONFIGURATION',
        'OPENAI_API_KEY environment variable is missing. Set OPENAI_API_KEY to execute real OpenAI reasoning.',
        { retryable: false }
      );
    }

    const payload = {
      model: this.model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `${instructions}\n\nIMPORTANT: You MUST respond ONLY with a single valid JSON object. Do not include markdown ticks (\`\`\`json) or extra conversational prose outside the JSON payload.`,
        },
        {
          role: 'user',
          content: typeof input === 'string' ? input : JSON.stringify(input, null, 2),
        },
      ],
      ...(tools && tools.length > 0 ? { tools } : {}),
    };

    const postData = JSON.stringify(payload);

    const options: https.RequestOptions = {
      hostname: this.baseUrl.replace(/^https?:\/\//, '').split('/')[0],
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    return new Promise<T>((resolve, reject) => {
      const req = https.request(options, (res) => {
        let responseData = '';
        res.on('data', (chunk) => (responseData += chunk));
        res.on('end', () => {
          if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
            return reject(
              createPlatformError(
                'OPENAI_API_ERROR',
                'CONNECTOR',
                `OpenAI API returned HTTP ${res.statusCode}: ${responseData}`,
                { retryable: res.statusCode >= 500 }
              )
            );
          }

          try {
            const parsedRes = JSON.parse(responseData);
            const contentString = parsedRes?.choices?.[0]?.message?.content;
            if (!contentString) {
              return reject(
                createPlatformError(
                  'OPENAI_EMPTY_RESPONSE',
                  'CONNECTOR',
                  'OpenAI API response choices[0].message.content was empty',
                  { retryable: false }
                )
              );
            }

            const cleanJson = contentString.replace(/```json/g, '').replace(/```/g, '').trim();
            const structuredResult = JSON.parse(cleanJson) as T;
            resolve(structuredResult);
          } catch (err: unknown) {
            reject(
              createPlatformError(
                'OPENAI_JSON_PARSE_ERROR',
                'CONNECTOR',
                `Failed to parse OpenAI JSON response: ${err instanceof Error ? err.message : String(err)}`,
                { retryable: false }
              )
            );
          }
        });
      });

      req.on('error', (err) => {
        reject(
          createPlatformError(
            'OPENAI_NETWORK_ERROR',
            'CONNECTOR',
            `Network error communicating with OpenAI API: ${err.message}`,
            { retryable: true }
          )
        );
      });

      req.write(postData);
      req.end();
    });
  }
}
