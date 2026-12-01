// Package assets embeds the files served by the backend.
package assets

import _ "embed"

//go:embed map/world.pmtiles
var WorldMap []byte

//go:embed schema/openapi.yaml
var OpenAPI []byte
