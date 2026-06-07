package com.example.demo.controller;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "http://localhost:3000")
public class FileUploadController {

    private static final String UPLOAD_DIR = "uploads/";

    private final Map<String, FileData> fileStore =
            new HashMap<>();


    // =============================
    // FILE UPLOAD API
    // =============================
    @PostMapping("/upload")
    public ResponseEntity<?> uploadFile(
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false)
            Integer expiryHours,

            @RequestParam(required = false)
            Boolean multiPeer
    ) {

        try {

            File uploadFolder =
                    new File(UPLOAD_DIR);

            if (!uploadFolder.exists()) {
                uploadFolder.mkdirs();
            }

            String token =
                    UUID.randomUUID()
                            .toString()
                            .substring(0, 8)
                            .toUpperCase();

            String storedName =
                    token + "_"
                            + file.getOriginalFilename();

            Path filePath =
                    Paths.get(
                            UPLOAD_DIR,
                            storedName
                    );

            Files.copy(
                    file.getInputStream(),
                    filePath,
                    StandardCopyOption.REPLACE_EXISTING
            );

            LocalDateTime expiryTime =
                    LocalDateTime.now()
                            .plusHours(24);

            FileData data =
                    new FileData(
                            token,
                            file.getOriginalFilename(),
                            file.getContentType(),
                            file.getSize(),
                            filePath.toString(),
                            expiryTime
                    );

            fileStore.put(token, data);

            Map<String, Object> response =
                    new HashMap<>();

            response.put(
                    "token",
                    token
            );

            response.put(
                    "filename",
                    file.getOriginalFilename()
            );

            response.put(
                    "size",
                    file.getSize()
            );

            response.put(
                    "expiresAt",
                    expiryTime.toString()
            );

            response.put(
                    "link",
                    true
            );

            return ResponseEntity.ok(response);

        } catch (IOException e) {

            return ResponseEntity
                    .badRequest()
                    .body("Upload failed");
        }
    }


    // =============================
    // FILE META API
    // =============================
    @GetMapping("/download/{token}/meta")
    public ResponseEntity<?> getMeta(
            @PathVariable String token
    ) {

        FileData data =
                fileStore.get(token);

        if (data == null) {
            return ResponseEntity
                    .notFound()
                    .build();
        }

        Map<String, Object> response =
                new HashMap<>();

        response.put(
                "filename",
                data.getFilename()
        );

        response.put(
                "size",
                data.getSize()
        );

        response.put(
                "type",
                data.getContentType()
        );

        return ResponseEntity.ok(response);
    }


    // =============================
    // FILE DOWNLOAD API
    // =============================
    @GetMapping("/download/{token}")
    public ResponseEntity<Resource>
    downloadFile(
            @PathVariable String token
    ) {

        try {

            FileData data =
                    fileStore.get(token);

            if (data == null) {

                return ResponseEntity
                        .notFound()
                        .build();
            }

            Path path =
                    Paths.get(
                            data.getPath()
                    );

            Resource resource =
                    new UrlResource(
                            path.toUri()
                    );

            return ResponseEntity.ok()
                    .header(
                            HttpHeaders.CONTENT_DISPOSITION,
                            "attachment; filename=\""
                                    + data.getFilename()
                                    + "\""
                    )
                    .body(resource);

        } catch (Exception e) {

            return ResponseEntity
                    .internalServerError()
                    .build();
        }
    }


    // =============================
    // FILE MODEL
    // =============================
    static class FileData {

        private final String token;
        private final String filename;
        private final String contentType;
        private final long size;
        private final String path;
        private final LocalDateTime expiresAt;

        public FileData(
                String token,
                String filename,
                String contentType,
                long size,
                String path,
                LocalDateTime expiresAt
        ) {

            this.token = token;
            this.filename = filename;
            this.contentType = contentType;
            this.size = size;
            this.path = path;
            this.expiresAt = expiresAt;
        }

        public String getToken() {
            return token;
        }

        public String getFilename() {
            return filename;
        }

        public String getContentType() {
            return contentType;
        }

        public long getSize() {
            return size;
        }

        public String getPath() {
            return path;
        }

        public LocalDateTime getExpiresAt() {
            return expiresAt;
        }
    }
}
