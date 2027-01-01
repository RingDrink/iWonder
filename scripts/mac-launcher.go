//go:build darwin

// The cross-built Mac package keeps the upstream Electron application intact.
// Locate both resources relative to this executable so a Finder move is safe.
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"syscall"
)

func launch() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	contents := filepath.Dir(filepath.Dir(exe))
	runtime := filepath.Join(contents, "Helpers", "Electron.app", "Contents", "MacOS", "Electron")
	resources := filepath.Join(contents, "Resources")
	archive := filepath.Join(resources, "reader.asar")
	if _, err = os.Stat(archive); err != nil {
		return err
	}
	if err = os.Chdir(resources); err != nil {
		return err
	}
	return syscall.Exec(runtime, append([]string{runtime, archive}, os.Args[1:]...), os.Environ())
}

func main() {
	if err := launch(); err != nil {
		fmt.Fprintln(os.Stderr, "Unable to start iWonder:", err)
		os.Exit(1)
	}
}
