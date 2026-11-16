{
  description = "Last-resort Typst compile service: OCI image built reproducibly with Nix";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs = { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};

      # node_modules as a fixed-output derivation: the lockfile pins @corbet-labs/ctypst 0.3.1
      # (npm) and its integrity; outputHash pins the resulting tree.
      deps = pkgs.stdenvNoCC.mkDerivation {
        name = "typst-compile-node-modules";
        src = pkgs.lib.fileset.toSource {
          root = ./.;
          fileset = pkgs.lib.fileset.unions [ ./package.json ./bun.lock ];
        };
        nativeBuildInputs = [ pkgs.bun ];
        dontFixup = true;
        buildPhase = ''
          export HOME=$TMPDIR
          bun install --production --frozen-lockfile --no-progress
        '';
        installPhase = "cp -r node_modules $out";
        outputHashMode = "recursive";
        outputHashAlgo = "sha256";
        outputHash = "sha256-fkScF8sFR4CnMjdxXrpZ9BEJHbugQ1loNrM32LWWQ7A=";
      };

      app = pkgs.runCommand "typst-compile-app" { } ''
        mkdir -p $out/app
        cp ${./server.js} $out/app/server.js
        cp ${./cache.js} $out/app/cache.js
        cp ${./auth.js} $out/app/auth.js
        cp ${./package.json} $out/app/package.json
        cp -r ${deps} $out/app/node_modules
      '';
    in
    {
      packages.${system} = {
        inherit deps app;
        image = pkgs.dockerTools.buildLayeredImage {
          name = "forge.corbet.ch/corbet-libre/typst-compile";
          tag = "latest-local"; # never pushed under this tag; CI tags by revision
          contents = [ pkgs.bun pkgs.cacert ];
          config = {
            Cmd = [ "${pkgs.bun}/bin/bun" "server.js" ];
            WorkingDir = "${app}/app";
            ExposedPorts."8000/tcp" = { };
            User = "65534:65534";
            Env = [ "PORT=8000" "SSL_CERT_FILE=${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt" ];
          };
        };
      };
    };
}
