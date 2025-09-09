package ex.k8s.demo.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.websocket.server.PathParam;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController("/log")
@Tag(name = "Log génération", description = "Génerer des logs pour tester projet")
public class LogController {

    @GetMapping("/{nbLog}")
    @Operation(
            summary = "Générer x logs",
            description = "Créer des logs en fonction du nombre reçu"
    )
    public void generateLog(
            @PathParam("nbLog") Integer nbLog) {

        Integer actualNbLog = 0;

        while (actualNbLog < nbLog){
            log.info("log numéro ".concat(actualNbLog.toString()));
            actualNbLog++;
        }



    }
    //todo swagger


}
