// Prints fresh secrets in the format of deploy/kippr.env.example.
import { randomBytes } from 'node:crypto'
import { generateVAPIDKeys } from 'web-push'

const v = generateVAPIDKeys()
console.log(`KIPPR_KEY=${randomBytes(32).toString('hex')}\nVAPID_PUBLIC=${v.publicKey}\nVAPID_PRIVATE=${v.privateKey}`)
