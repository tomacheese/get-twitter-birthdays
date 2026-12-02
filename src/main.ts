import { TwitterOpenApi } from 'twitter-openapi-typescript'
import fs from 'node:fs'
import {
  GOOGLE_CREDENTIALS_PATH,
  OUTPUT_PATH,
  PROGRESS_PATH,
  SYNC_CALENDAR_STRICT,
} from './shared/config'
import { getAuthCookies, resolveCredentials } from './infra/auth'
import { cleanupCycleTLS, cycleTLSFetchWithProxy } from './infra/cycletls'
import { loadConfig, saveOutput } from './infra/storage'
import { fetchFollowingUsers } from './core/following'
import { withRetry } from './shared/retry'
import { authenticateGoogle } from './infra/google-auth'
import { syncToGoogleCalendar } from './core/calendar-sync'

/**
 * CLI entry point: fetches following users and birthdays, writes the output, then optionally syncs to Google Calendar.
 * @returns Process exit code
 */
async function main(): Promise<number> {
  let exitCode = 0
  try {
    const config = loadConfig()
    const credentials = resolveCredentials(config)

    process.env.TWITTER_USERNAME ??= credentials.username

    const { authToken, ct0 } = await getAuthCookies(credentials)

    const api = new TwitterOpenApi()
    TwitterOpenApi.fetchApi = cycleTLSFetchWithProxy
    const client = await api.getClientFromCookies({
      auth_token: authToken,
      ct0,
    })
    const userResponse = await withRetry(
      () =>
        client.getUserApi().getUserByScreenName({
          screenName: credentials.username,
        }),
      {
        maxRetries: 3,
        baseDelayMs: 2000,
        operationName: 'Fetch current user',
      }
    )

    const currentUser = userResponse.data.user
    const currentUserId = currentUser?.restId ?? currentUser?.id
    if (!currentUserId) {
      throw new Error('Failed to resolve current user id')
    }

    const { output, complete } = await fetchFollowingUsers(
      client,
      currentUserId,
      credentials.username,
      OUTPUT_PATH,
      PROGRESS_PATH
    )
    saveOutput(OUTPUT_PATH, output)

    console.log(
      `Found ${output.totalWithBirthdate} birthdays out of ${output.totalFollowing} followed users.`
    )
    console.log(`Saved to ${OUTPUT_PATH}`)

    // Sync to Google Calendar when the credentials file exists
    if (fs.existsSync(GOOGLE_CREDENTIALS_PATH)) {
      try {
        console.log()
        const oauth2Client = await authenticateGoogle()
        await syncToGoogleCalendar(oauth2Client, output, {
          followingComplete: complete,
        })
      } catch (error) {
        console.error(
          '❌ An error occurred during Google Calendar sync:',
          error
        )
        if (SYNC_CALENDAR_STRICT) {
          exitCode = 1
        }
      }
    }
  } catch (error) {
    console.error('Fatal error occurred', error)
    exitCode = 1
  } finally {
    await cleanupCycleTLS()
  }

  return exitCode
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode
  })
  .catch((error: unknown) => {
    console.error('Fatal error occurred', error)
    process.exitCode = 1
  })
