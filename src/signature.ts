// Windows updates carry a signature made with MouseGuide's own signing key (the one that signs the Mac app), so a
// file swapped on the release page is refused even when its checksum was swapped too. No Electron imports, for tests.
import { createPublicKey, verify } from 'node:crypto';

// MouseGuide Code Signing, SHA-1 350cb1f8b380a4b14282eba3e8315f0203190303 (the Mac app's designated requirement).
export const SIGNING_CERT = `-----BEGIN CERTIFICATE-----
MIID/zCCAmegAwIBAgIJAJH3niqRojycMA0GCSqGSIb3DQEBCwUAMCIxIDAeBgNV
BAMMF01vdXNlR3VpZGUgQ29kZSBTaWduaW5nMB4XDTI2MTEzMDIwMjMwMloXDTQ2
MTEyNTIwMjMwMlowIjEgMB4GA1UEAwwXTW91c2VHdWlkZSBDb2RlIFNpZ25pbmcw
ggGiMA0GCSqGSIb3DQEBAQUAA4IBjwAwggGKAoIBgQDYmPmwVVSJfJaWfQ62F1Cp
RoREzyaSdLROD6FppJ16i/nWUxRYlepvcOYLQnZUjrDmDQkZF3Rv8cgJrHbJIqLY
EYjbG7lILF/GZGfA8SSPeuF6EURtBp7LW/ULGrAadkNV+VifzSvEEkGycpZtIAOX
eQ30d00/bJmNWGO8ptrtDp6w1CQB0R10tlfskz2sRfn5t8L4/i7PIlfq68d4E8ZO
5dOqToDyfd4WEntuQvIqbWVs5FUOxjDHAzMLb3/oMEsDAElXru6sSCSx+sq63Q/H
RjuWN3Kd4li1qDbnRST3eSUhXYP2BuYZoTIi/uPc+laAwHRTh0pTGAQtVkl6Xh9n
OIajUoWdtXk+lYEBd3U7Oe2eV/42F9eTKCmldME1s3HDJqCbwqc0gefs23YIfriY
BTw5b6i5mSMrblwxsMbQ0y8EjLZO4eueXSNRbFXImAQJCFMLyn2QLf4eDUTduX9n
cIc5lFoUNCjCMxtoHU44rvYJP7VseymG6nMbFQd083ECAwEAAaM4MDYwDAYDVR0T
AQH/BAIwADAOBgNVHQ8BAf8EBAMCB4AwFgYDVR0lAQH/BAwwCgYIKwYBBQUHAwMw
DQYJKoZIhvcNAQELBQADggGBAALhv/3ErP6o6RbldCeyGH0dT9jSzoYMSGCKWhjw
eLxkQifxPE9zPS1n0Cyl7zCvrgh/O4ILFGqkpeH3+kDUgxPfFw3B6hC48vqNA3zA
+pxR8Y17ca/kkDrYlMyiHZ61fjdXtDDhaAxsy3IJgmgChCjHRaNbNq9XTdytpxqQ
PuFTZG16AoEut+fqCsRyAb4B8R184j2XcHj/yMaPC+ByzX/T6Bxo8eCqA0F+px1R
yPSV5wy8tNPMGeX8m01OQ84Uj2qaNWVr5emSqJ4d3vF3sisQG28sKp9AYkS+pRgW
hCbKt7jAmRQcBUOzckfRW1rzyWuZmTVUmx1CB/QKpNn8sfdFVO1T5aw91UuoOIL1
Rk7FvjTrPUcOhQimO9Y/F712S+0AHfJdXuLoy57jlpf3WNX8JBpzq6zl0PnFgRWR
fgG/RlDWs/dQ5nXCvyG5DmbyuSjOWTOSTriT8hM+OMUQ9ba3QlVHulHfNZKyuNt4
Pra25dzcpTF4G7X0tY6lktBXdw==
-----END CERTIFICATE-----
`;

// The release job signs "<file name> <SHA-256 hex>" (see .github/workflows/build.yml, "Publish the release").
export function releaseSigned(name: string, sha256: string, sig: Uint8Array, cert = SIGNING_CERT): boolean {
  try { return verify('sha256', Buffer.from(`${name} ${sha256}`), createPublicKey(cert), sig); } catch { return false; }
}
