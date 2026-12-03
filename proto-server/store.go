package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const maxCanvasDimension = 100000

type Page struct {
	Bindings     []json.RawMessage            `json:"bindings,omitempty"`
	InitialState string                       `json:"initialState,omitempty"`
	ID           string                       `json:"id"`
	Name         string                       `json:"name"`
	Canvas       Canvas                       `json:"canvas"`
	Elements     []map[string]json.RawMessage `json:"elements"`
}

type Project struct {
	Timelines  []json.RawMessage            `json:"timelines"`
	Pages      []Page                       `json:"pages,omitempty"`
	StartPage  string                       `json:"startPage,omitempty"`
	Components []json.RawMessage            `json:"components"`
	ID         string                       `json:"id"`
	Name       string                       `json:"name"`
	UpdatedAt  string                       `json:"updatedAt"`
	Canvas     Canvas                       `json:"canvas"`
	Elements   []map[string]json.RawMessage `json:"elements"`
}

type Canvas struct {
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	Background string `json:"background"`
}

func (p Project) validate() error {
	if strings.TrimSpace(p.ID) == "" {
		return errors.New("id must not be empty")
	}
	if strings.TrimSpace(p.Name) == "" {
		return errors.New("name must not be empty")
	}
	if p.Pages != nil {
		seen := map[string]bool{}
		for _, page := range p.Pages {
			if seen[page.ID] {
				return errors.New("duplicate page")
			}
			seen[page.ID] = true
			if err := (Project{ID: page.ID, Name: page.Name, Canvas: page.Canvas, Elements: page.Elements}).validate(); err != nil {
				return err
			}
		}
		if !seen[p.StartPage] {
			return errors.New("invalid start page")
		}
		return nil
	}
	if p.Canvas.Width <= 0 || p.Canvas.Width > maxCanvasDimension {
		return fmt.Errorf("canvas.width must be between 1 and %d", maxCanvasDimension)
	}
	if p.Canvas.Height <= 0 || p.Canvas.Height > maxCanvasDimension {
		return fmt.Errorf("canvas.height must be between 1 and %d", maxCanvasDimension)
	}
	if p.Elements == nil {
		return errors.New("elements must be present and must be an array")
	}
	for i, element := range p.Elements {
		if element == nil {
			return fmt.Errorf("elements[%d] must be an object", i)
		}
	}
	return nil
}

func saveProject(path string, project Project) error {
	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')

	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}

	file, err := os.CreateTemp(dir, "."+filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	tempPath := file.Name()
	defer os.Remove(tempPath)
	defer file.Close()

	if _, err := file.Write(data); err != nil {
		return err
	}
	if err := file.Sync(); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(tempPath, path)
}
