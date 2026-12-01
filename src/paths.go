package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"path"
	"strings"
)

type pathFile struct {
	Name    string          `json:"name"`
	GeoJSON json.RawMessage `json:"geojson"`
}

func servePathFiles(directory fs.FS) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		result := struct {
			Files      []pathFile `json:"files"`
			Unreadable []string   `json:"unreadable"`
		}{Files: []pathFile{}, Unreadable: []string{}}

		err := fs.WalkDir(directory, ".", func(name string, entry fs.DirEntry, walkErr error) error {
			if walkErr != nil {
				if name == "." {
					if errors.Is(walkErr, fs.ErrNotExist) {
						return nil
					}
					return walkErr
				}
				result.Unreadable = append(result.Unreadable, name)
				return nil
			}
			if !entry.Type().IsRegular() || !strings.EqualFold(path.Ext(name), ".json") {
				return nil
			}
			data, err := fs.ReadFile(directory, name)
			data = bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
			if err != nil || !json.Valid(data) {
				result.Unreadable = append(result.Unreadable, name)
				return nil
			}
			result.Files = append(result.Files, pathFile{Name: name, GeoJSON: data})
			return nil
		})
		if err != nil {
			log.Printf("read GeoJSON route directory: %v", err)
			http.Error(w, "Route files could not be read", http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, result)
	}
}
