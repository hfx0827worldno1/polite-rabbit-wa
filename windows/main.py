"""PyInstaller entry. Runtime deps are imported only when the window starts."""
from polite_rabbit.app import main

if __name__ == "__main__":
    main()
