// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "WACompanion",
    platforms: [.macOS(.v15)],
    products: [
        .executable(name: "WACompanionApp", targets: ["WACompanionApp"])
    ],
    targets: [
        .target(
            name: "WACompanionCore",
            linkerSettings: [
                .linkedLibrary("sqlite3")
            ]
        ),
        .executableTarget(
            name: "WACompanionApp",
            dependencies: ["WACompanionCore"]
        ),
        .testTarget(
            name: "WACompanionCoreTests",
            dependencies: ["WACompanionCore"]
        )
    ]
)
